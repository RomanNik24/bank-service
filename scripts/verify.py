import time, statistics, concurrent.futures, shutil, subprocess, os
from fastapi.testclient import TestClient
from fixtures import isolated, app, core, files
from psycopg.conninfo import conninfo_to_dict
import psycopg

with isolated(), TestClient(app) as client:
    with core.pool().connection() as c:
        c.execute(
            "insert into tasks(prototype,data,status) select prototype,data,'published' from tasks cross join generate_series(1,979) where id=1"
        )
        c.execute("analyze tasks")

    def run(i):
        path = "/api/v1/" + ("catalog" if i % 2 else "tasks?direction=profile")
        start = time.perf_counter()
        r = client.get(path)
        assert r.status_code == 200
        if not i % 2:
            assert r.json()["total"] == 1000
        return time.perf_counter() - start

    run(0)
    run(1)
    with concurrent.futures.ThreadPoolExecutor(20) as ex:
        times = list(ex.map(run, range(200)))
    for name, group in [("catalog", times[1::2]), ("tasks", times[::2])]:
        print(name, "p95", round(statistics.quantiles(group, n=100)[94] * 1000), "ms")
    headers = {"Authorization": "Bearer fixture"}
    r = client.post(
        "/api/v1/admin/tasks/1/files",
        files={"file": ("x.txt", b"fixture")},
        headers=headers,
    )
    assert r.status_code == 201
    cfg = conninfo_to_dict(os.environ["DATABASE_URL"])
    env = os.environ | {"PGPASSWORD": cfg.pop("password")}
    opts = ["-h", cfg["host"], "-p", cfg.get("port", "5432"), "-U", cfg["user"]]
    tmp = files.root
    backup = tmp / "db.dump"
    subprocess.run(
        ["pg_dump", *opts, "-Fc", "-f", backup, cfg["dbname"]], env=env, check=True
    )
    shutil.copytree(tmp / "files", tmp / "copy")
    name = cfg["dbname"] + "_restore"
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
        db.execute("create database " + name)
        try:
            subprocess.run(
                ["pg_restore", *opts, "-e", "-d", name, backup], check=True, env=env
            )
            with psycopg.connect(
                **(cfg | {"dbname": name, "password": env["PGPASSWORD"]})
            ) as conn:
                assert (
                    conn.execute("select count(*) from bank.tasks").fetchone()[0]
                    == 1001
                )
                key = conn.execute("select key from bank.files").fetchone()[0]
                assert (tmp / "copy" / key).read_bytes() == b"fixture"
                print("Restore OK")
        finally:
            db.execute("drop database " + name)
