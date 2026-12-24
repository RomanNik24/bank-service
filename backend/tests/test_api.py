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
                        c.execute(
                            Path("supabase/migrations/001.sql").read_text(
                                encoding="utf-8-sig"
                            )
                        )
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
