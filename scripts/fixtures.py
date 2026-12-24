from pathlib import Path
import sys, os, uuid, tempfile
import psycopg, uvicorn
from psycopg.conninfo import conninfo_to_dict, make_conninfo

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
from app import core, files
from app.main import app
from app.tasks import Record, save
from contextlib import contextmanager


@contextmanager
def isolated():
    cfg = conninfo_to_dict(os.environ["DATABASE_URL"])
    if cfg["host"] not in ("localhost", "127.0.0.1"):
        raise RuntimeError("Только локальная БД")
    name = "test_" + uuid.uuid4().hex
    with (
        psycopg.connect(**cfg, autocommit=True) as db,
        tempfile.TemporaryDirectory() as tmp,
    ):
        db.execute("create database " + name)
        try:
            os.environ["DATABASE_URL"] = make_conninfo(**(cfg | {"dbname": name}))
            os.environ["LOCAL_OWNER"] = "fixture"
            core.url = files.url = ""
            files.root = Path(tmp)
            with core.pool().connection() as c:
                c.execute(
                    (root / "supabase/migrations/001.sql").read_text(
                        encoding="utf-8-sig"
                    )
                )
                for d in ("profile", "base"):
                    n = c.execute(
                        "insert into numbers(direction,pos,name) values(%s,1,'Геометрия') returning id",
                        (d,),
                    ).fetchone()["id"]
                    t = c.execute(
                        "insert into topics(parent,pos,name) values(%s,1,'Треугольники') returning id",
                        (n,),
                    ).fetchone()["id"]
                    c.execute(
                        "insert into topics(parent,pos,name) values(%s,2,'Пустая тема')",
                        (n,),
                    )
                    c.execute(
                        "insert into prototypes(parent,pos,name) values(%s,1,'Катеты')",
                        (t,),
                    )
                r = Record(
                    prototype=1,
                    body="Вычислите $3+4$.",
                    answer="7",
                    solution="Сумма равна 7.",
                    note="test",
                    original=True,
                    difficulty=1,
                    year="2027",
                    source="Демо",
                )
                save(c, r)
                c.execute(
                    "insert into tasks(prototype,data,status) select prototype,data,'published' from tasks cross join generate_series(1,21)"
                )
            yield
        finally:
            if core.pool.cache_info().currsize:
                core.pool().close()
            db.execute("drop database " + name + " with (force)")


if __name__ == "__main__":
    import subprocess, threading, time

    with isolated():
        server = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=58100, log_level="warning")
        )
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("Порт тестового API занят")
                time.sleep(0.1)
            else:
                raise RuntimeError("Тестовый API недоступен")
            cmd = [
                "node",
                "node_modules/@playwright/test/cli.js",
                "test",
                *sys.argv[1:],
            ]
            raise SystemExit(
                subprocess.call(
                    cmd,
                    cwd=root / "frontend",
                    env=os.environ | {"BANK_LOG_DIR": str(files.root)},
                )
            )
        finally:
            server.should_exit = True
            thread.join(10)
