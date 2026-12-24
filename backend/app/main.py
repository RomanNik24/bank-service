from contextlib import asynccontextmanager
import os
from fastapi import FastAPI, Query
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from psycopg import IntegrityError
from .core import DB, pool, get, present, fail
from . import tasks, files


@asynccontextmanager
async def lifespan(app):
    yield
    if pool.cache_info().currsize:
        pool().close()
        pool.cache_clear()


app = FastAPI(lifespan=lifespan)
if os.getenv("WEB_ORIGIN"):
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[os.environ["WEB_ORIGIN"]],
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.exception_handler(IntegrityError)
async def conflict(request, e):
    return JSONResponse({"detail": "Проверьте родителя и уникальность записи"}, 409)


@app.middleware("http")
async def privacy(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


app.include_router(files.router, prefix="/api/v1")
app.include_router(tasks.router, prefix="/api/v1")


@app.get("/api/v1/catalog")
def tree(c=DB):
    out = {}
    for table, field in zip(
        ("directions", "numbers", "topics", "prototypes"),
        ("direction", "number", "topic", "prototype"),
    ):
        key = "code" if field == "direction" else "id"
        out[table] = (
            c.execute(f"""select a.*,coalesce(b.total,0) total from {table} a left join
  (select {field},count(*) total from paths join tasks using(prototype) where status='published' group by {field}) b on a.{key}=b.{field} order by pos,a.{key}""").fetchall()
        )
    return out


@app.get("/api/v1/tasks/{id}")
def task(id: int, c=DB):
    return get(c, id)


@app.get("/api/v1/tasks")
def listing(
    direction: str,
    number: int | None = None,
    topic: int | None = None,
    prototype: int | None = None,
    page: int = Query(1, ge=1, le=1000000),
    q: str = Query("", max_length=200),
    c=DB,
):
    if not c.execute("select 1 from directions where code=%s", (direction,)).fetchone():
        fail("Нет направления")
    where = ["status='published'", "direction=%s"]
    args = [direction]
    for table, field, value in (
        ("numbers", "number", number),
        ("topics", "topic", topic),
        ("prototypes", "prototype", prototype),
    ):
        if value is None:
            continue
        if not c.execute(
            f"""select 1 from numbers n left join topics t on n.id=t.parent left join prototypes p on t.id=p.parent where direction=%s and (%s::int is null or n.id=%s) and (%s::int is null or t.id=%s) and ({"p.id=%s" if prototype is not None else "%s::int is null"})""",
            (direction, number, number, topic, topic, prototype),
        ).fetchone():
            fail("Несовместимые разделы")
        where.append(field + "=%s")
        args.append(value)
    if q.strip():
        where.append(
            "(id::text=%s or to_tsvector('russian',(data->>'body')||' '||(data->>'source')) @@ plainto_tsquery('russian',%s))"
        )
        args.extend([q.strip()] * 2)
    sql = " from paths join tasks using(prototype) where " + " and ".join(where)
    total = c.execute("select count(*) total" + sql, args).fetchone()["total"]
    rows = c.execute(
        "select *"
        + sql
        + " order by num,tp,topic,pp,prototype,data->>'difficulty',id limit 20 offset %s",
        args + [(page - 1) * 20],
    ).fetchall()
    return {"items": [present(c, row) for row in rows], "total": total, "page": page}
