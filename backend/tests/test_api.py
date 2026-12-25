import os, uuid
from pathlib import Path
import psycopg, pytest
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from fastapi.testclient import TestClient
from app import core, files
from app.main import app


@pytest.fixture(scope="module")
def api(tmp_path_factory):
    cfg = conninfo_to_dict(os.environ["DATABASE_URL"])
    assert cfg["host"] in ("localhost", "127.0.0.1")
    name = "test_" + uuid.uuid4().hex
    with psycopg.connect(**cfg, autocommit=True) as db:
        db.execute("create database " + name)
        try:
            with pytest.MonkeyPatch.context() as m:
                m.setenv("DATABASE_URL", make_conninfo(**(cfg | {"dbname": name})))
                m.setenv("LOCAL_OWNER", "test-owner")
                m.setattr(core, "url", "")
                m.setattr(files, "url", "")
                m.setattr(files, "root", tmp_path_factory.mktemp("files"))
                with TestClient(
                    app,
                    base_url="http://test/api/v1/",
                    headers={"Authorization": "Bearer test-owner"},
                ) as client:
                    with core.pool().connection() as c:
                        for migration in sorted(
                            (
                                Path(__file__).resolve().parents[2]
                                / "supabase/migrations"
                            ).glob("*.sql")
                        ):
                            c.execute(migration.read_text(encoding="utf-8-sig"))
                    yield client
        finally:
            db.execute("drop database " + name)


def test_workflow(api):
    a = api
    assert len(a.get("catalog").json()["directions"]) == 5
    for h, s in [("", 401), ("Bearer unknown", 403)]:
        assert a.get("admin/tasks", headers={"Authorization": h}).status_code == s
    p = "profile"
    for section in ("numbers", "topics", "prototypes"):
        res = a.post("admin/" + section, json=dict(name="Тест", parent=p, pos=1))
        assert res.status_code == 201, res.text
        p = res.json()["id"]
    assert a.get(f"tasks?direction=base&prototype={p}").status_code == 422
    body = dict(
        prototype=p,
        body="Катеты",
        year="2027",
        answer="5",
        solution="По теореме",
        difficulty=1,
        source="Автор",
        original=True,
        note="private",
    )
    h = {"Idempotency-Key": "one"}
    first = a.post("admin/tasks", json=body, headers=h)
    assert first.status_code == 201, first.text
    assert first.json() == a.post("admin/tasks", json=body, headers=h).json()
    path = "admin/tasks/1"
    assert a.get("tasks/1").status_code == 404
    for k in ["body", "solution", "answer", "difficulty", "source", "year", "note"]:
        r = a.post("admin/tasks", json={x: y for x, y in body.items() if x != k})
        assert (
            a.post(
                "admin/tasks/%s/publish" % r.json()["id"], json={"version": 1}
            ).status_code
            == 422
        )
    assert (
        a.post(path + "/files", files={"file": ("x.png", b"fake")}).status_code == 422
    )
    assert (
        a.post(path + "/files", files={"file": ("x.txt", b"x" * 20971521)}).status_code
        == 413
    )
    for i in [1, 2]:
        assert (
            a.post(path + "/files", files={"file": ("a.txt", b"hello")}).status_code
            == 201
        )
    assert a.get("files/1", headers={"Authorization": ""}).status_code == 404
    body.update(attachments=[1, 2], version=1)
    assert a.patch(path, json=body).status_code == 200
    assert a.patch(path, json=body).status_code == 409
    assert a.post(path + "/publish", json={"version": 2}).status_code == 200
    assert "private" not in a.get("tasks/1").text
    for q in ["1", "Катеты", "Автор"]:
        assert (
            a.get("tasks", params={"direction": "profile", "q": q}).json()["total"] == 1
        )
    assert a.get("files/2").content == b"hello"
    assert a.post(path + "/archive", json={"version": 3}).status_code == 200
    assert a.get("tasks/1").status_code == 200
    assert a.get("catalog").json()["directions"][0]["total"] == 0
    assert a.post(path + "/unpublish", json={"version": 4}).status_code == 200
    assert a.get("files/1", headers={"Authorization": ""}).status_code == 404
    assert a.get("tasks/1").status_code == 404


def test_history_and_trash(api):
    a = api
    prototype = a.get("catalog").json()["prototypes"][0]["id"]
    record = dict(
        prototype=prototype,
        body="Сложите числа",
        answer="3",
        solution="Один плюс два",
        year="2026",
        original=True,
        note="скрытыймаркер",
        source="Учебник",
        difficulty=1,
        tags=["Арифметика"],
    )
    task = a.post("admin/tasks", json=record).json()["id"]
    path = f"admin/tasks/{task}"
    file = a.post(path + "/files", files={"file": ("a.txt", b"data")}).json()["id"]
    record.update(attachments=[file], version=1)
    assert a.patch(path, json=record).status_code == 200
    assert a.post(path + "/publish", json={"version": 2}).status_code == 200
    for q in ["арифм", "Слож уче", f"№{task}"]:
        assert (
            a.get("tasks", params={"direction": "all", "q": q}).json()["items"][0]["id"]
            == task
        )
    assert a.get("tasks?direction=all&q=скрытыймаркер").json()["total"] == 0
    assert a.get(path + "/history", headers={"Authorization": ""}).status_code == 401
    assert a.get(path + "/history/2").json()["note"] == record["note"]
    assert a.post(path + "/trash", json={"version": 2}).status_code == 409
    assert a.post(path + "/trash", json={"version": 3}).status_code == 200
    assert a.get(f"tasks/{task}").status_code == 404
    assert a.get(f"files/{file}", headers={"Authorization": ""}).status_code == 404
    assert a.get("admin/tasks?status=trash").json()[0]["id"] == task
    assert a.get("admin/tasks?q=арифм").json() == []
    assert a.post(path + "/publish", json={"version": 4}).status_code == 409
    assert a.post(path + "/restore", json={"version": 4}).json()["status"] == "draft"
    assert a.get(f"tasks/{task}").status_code == 404
    record.update(body="Другой текст", version=5, attachments=[])
    assert a.patch(path, json=record).status_code == 200
    assert a.delete(path + f"/files/{file}").status_code == 200
    assert (
        a.post(path + "/revert", json={"version": 6, "revision": 2}).json()["version"]
        == 7
    )
    restored = a.get(path).json()
    assert restored["body"] == "Сложите числа"
    assert restored["files"][0]["id"] == file
    assert a.post(path + "/publish", json={"version": 7}).status_code == 200
    assert a.get(f"files/{file}", headers={"Authorization": ""}).content == b"data"


def test_copy_files(api):
    prototype = api.get("catalog").json()["prototypes"][0]["id"]
    id = api.post("admin/tasks", json={"prototype": prototype}).json()["id"]
    path = f"admin/tasks/{id}"
    file = api.post(path + "/files", files={"file": ("x.txt", b"copy")}).json()["id"]
    assert (
        api.patch(
            path,
            json=dict(
                prototype=prototype,
                body=f"[Текст](/api/v1/files/{file})",
                attachments=[file],
                version=1,
            ),
        ).status_code
        == 200
    )

    def duplicate():
        return api.post(
            path + "/duplicate",
            json={"version": 2},
            headers={"Idempotency-Key": "copy"},
        ).json()["id"]

    copied = duplicate()
    assert copied != id and duplicate() == copied
    result = api.get(f"admin/tasks/{copied}").json()
    other = result["attachments"][0]
    assert other != file and result["body"] == f"[Текст](/api/v1/files/{other})"
    assert result["status"] == "draft"
    assert api.get(f"admin/files/{other}").content == b"copy"
    assert api.get(f"files/{other}", headers={"Authorization": ""}).status_code == 404


def test_order_ignores_topic_and_difficulty(api):
    number = api.get("catalog").json()["numbers"][0]["id"]

    def branch(table, name, parent, pos):
        return api.post(
            "admin/" + table, json={"name": name, "parent": parent, "pos": pos}
        ).json()["id"]

    def publish(name, pos, difficulty):
        topic = branch("topics", name, number, pos)
        prototype = branch("prototypes", name, topic, 1)
        task = api.post(
            "admin/tasks",
            json=dict(
                prototype=prototype,
                body="контрольпорядка",
                source="Тест",
                note="Тест",
                answer="2",
                solution="1 + 1",
                original=True,
                year="2026",
                difficulty=difficulty,
            ),
        ).json()["id"]
        assert (
            api.post(f"admin/tasks/{task}/publish", json={"version": 1}).status_code
            == 200
        )
        return task

    ids = [publish("Поздняя тема", 12, 3), publish("Ранняя тема", 2, 1)]
    for extra in ({}, {"collection": "author"}, {"q": "контрольпорядка"}):
        rows = api.get(
            "tasks", params={"direction": "profile", "number": number, **extra}
        ).json()["items"]
        assert [row["id"] for row in rows if row["id"] in ids] == ids
