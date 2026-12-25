import os, secrets, hashlib, json
from pathlib import Path
from functools import lru_cache
import httpx
from dotenv import load_dotenv
from fastapi import Header, Depends, HTTPException
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

root = Path(__file__).resolve().parents[2] / ".local"
load_dotenv(root / "local.env")
url = os.getenv("SUPABASE_URL", "")


@lru_cache
def pool():
    return ConnectionPool(
        os.environ["DATABASE_URL"],
        open=True,
        min_size=1,
        max_size=8,
        timeout=5,
        kwargs={
            "row_factory": dict_row,
            "options": "-c search_path=bank",
            "prepare_threshold": None,
        },
    )


def db():
    with pool().connection() as c:
        yield c


DB = Depends(db, scope="function")


def fail(message, status=422):
    raise HTTPException(status, message)


def owner(authorization: str = Header("")):
    if not authorization.startswith("Bearer "):
        fail("Требуется вход", 401)
    token = authorization[7:]
    if url:
        try:
            r = httpx.get(
                url + "/auth/v1/user",
                headers={
                    "apikey": os.environ["SUPABASE_ANON_KEY"],
                    "Authorization": authorization,
                },
                timeout=6,
            )
            if r.status_code != 200:
                fail("Сессия истекла", 401)
            if r.json().get("id") == os.environ["OWNER_ID"]:
                return
        except httpx.HTTPError:
            fail("Сервис входа недоступен", 503)
    elif os.getenv("LOCAL_OWNER") and secrets.compare_digest(
        token.encode(), os.environ["LOCAL_OWNER"].encode()
    ):
        return
    fail("Нет доступа", 403)


def once(c, key, payload, action):
    if not key:
        return action()
    if len(key) > 128:
        fail("Длинный ключ")
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
    c.execute("select pg_advisory_xact_lock(hashtext(%s))", (key,))
    old = c.execute("select * from operations where key=%s", (key,)).fetchone()
    if old:
        if old["digest"] != digest:
            fail("Ключ уже использован", 409)
        return old["result"]
    result = action()
    c.execute(
        "insert into operations(key,digest,result) values(%s,%s,%s)",
        (key, digest, Jsonb(result)),
    )
    return result


def get(c, id, admin=False, lock=False):
    row = c.execute(
        "select * from tasks join paths using(prototype) where id=%s"
        + (" for update of tasks" if lock else ""),
        (id,),
    ).fetchone()
    if not row or (not admin and row["status"] not in ("published", "archived")):
        fail("Задача недоступна", 404)
    return present(c, row, admin)


def present(c, row, admin=False, grouped=None):
    data = row.pop("data")
    if not admin:
        data.pop("note", None)
    files = (
        grouped.get(row["id"], [])
        if grouped is not None
        else c.execute(
            "select id,name,mime,size,section,description,active from files where task=%s and not hidden and (active or %s) order by id",
            (row["id"], admin),
        ).fetchall()
    )
    return dict(row, **data, files=files)
