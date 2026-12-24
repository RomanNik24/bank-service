import re
from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, ConfigDict, HttpUrl, Field, ValidationError
from psycopg.types.json import Jsonb
from .core import DB, owner, fail, get, once

router = APIRouter(prefix="/admin", dependencies=[Depends(owner)])


class Record(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_max_length=100000
    )
    prototype: int
    body: str = ""
    answer: str = ""
    solution: str = ""
    difficulty: int = Field(default=0, ge=0, le=3)
    year: str = ""
    source: str = ""
    link: str = ""
    original: bool = False
    note: str = ""
    tags: list[str] = []
    attachments: list[int] = []
    version: int = 0


def check(c, r, id, full):
    if not c.execute("select 1 from prototypes where id=%s", (r.prototype,)).fetchone():
        fail("Выберите прототип")
    if r.link:
        try:
            u = HttpUrl(r.link)
            if u.scheme != "https" or u.username:
                fail("Нужна ссылка HTTPS")
        except ValidationError:
            fail("Неверная ссылка")
    files = c.execute(
        "select * from files where task=%s and id=any(%s)", (id, r.attachments)
    ).fetchall()
    if len(files) != len(r.attachments):
        fail("Проверьте вложения")
    for section in ("body", "solution", "answer"):
        refs = re.findall(r"/api/v1/files/(\d+)", getattr(r, section))
        if not set(refs) <= {str(f["id"]) for f in files if f["section"] == section}:
            fail("Проверьте ссылки на файлы")
    if not full:
        return
    errors = {}
    for k in ("body", "solution", "answer", "source", "note"):
        if not re.search(
            r"[\w]", re.sub(r"<[^>]*>|!\[[^]]*\]\([^)]*\)|[_\s]", "", getattr(r, k))
        ):
            errors[k] = "Заполните поле"
    if not re.fullmatch("[1-9][0-9]{3}", r.year):
        errors["year"] = "Введите год"
    if not r.original and not r.link:
        errors["link"] = "Укажите страницу материала"
    if not r.difficulty:
        errors["difficulty"] = "Выберите сложность"
    if errors:
        fail(errors)


def save(c, r, id=None, action=""):
    old = get(c, id, True, True) if id else None
    if old and r.version != old["version"]:
        fail("Другая вкладка изменила задачу. Загрузите актуальную версию.", 409)
    if old and r.prototype != old["prototype"]:
        fail("Перемещение запрещено")
    status = {"publish": "published", "unpublish": "draft", "archive": "archived"}.get(
        action, old["status"] if old else "draft"
    )
    if action == "archive" and old["status"] != "published":
        fail("Архивируются только опубликованные задачи")
    check(c, r, id, status != "draft")
    data = Jsonb(r.model_dump(exclude={"prototype", "version"}))
    if old:
        c.execute(
            "update tasks set status=%s,data=%s,version=version+1,updated=now() where id=%s",
            (status, data, id),
        )
    else:
        id = c.execute(
            "insert into tasks(prototype,data) values(%s,%s) returning id",
            (r.prototype, data),
        ).fetchone()["id"]
    c.execute("update files set active=id=any(%s) where task=%s", (r.attachments, id))
    duplicate = bool(
        r.link
        and c.execute(
            "select 1 from tasks where id<>%s and data->>'link'=%s", (id, r.link)
        ).fetchone()
    )
    return {
        "id": id,
        "version": r.version + 1 if old else 1,
        "status": status,
        "duplicate": duplicate,
    }


@router.get("/tasks")
def listing(status: str = "", page: int = 1, c=DB):
    return c.execute(
        "select id,prototype,status,version,left(data->>'body',100) body from tasks where (%s='' or status=%s) order by updated desc,id desc limit 50 offset %s",
        (status, status, max(page - 1, 0) * 50),
    ).fetchall()


@router.get("/tasks/{id}")
def detail(id: int, c=DB):
    return get(c, id, True)


@router.post("/tasks", status_code=201)
def create(r: Record, c=DB, idempotency_key: str = Header("")):
    return once(c, idempotency_key, ["create", r.model_dump()], lambda: save(c, r))


@router.patch("/tasks/{id}")
def patch(id: int, r: Record, c=DB, idempotency_key: str = Header("")):
    return once(c, idempotency_key, [id, r.model_dump()], lambda: save(c, r, id))


@router.post("/tasks/{id}/{action}")
def transition(
    id: int, action: str, payload: dict, c=DB, idempotency_key: str = Header("")
):
    if action not in ("publish", "unpublish", "archive"):
        fail("Неизвестная операция", 404)

    def run():
        row = get(c, id, True, True)
        if payload.get("version") != row["version"]:
            fail("Версия изменилась", 409)
        return save(c, Record(**{k: row[k] for k in Record.model_fields}), id, action)

    return once(c, idempotency_key, [id, action, payload], run)


class Node(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    pos: int = Field(gt=0)
    parent: int | str | None = None


@router.post("/{collection}", status_code=201)
@router.patch("/{collection}/{id}")
def classify(
    collection: str,
    r: Node,
    id: int | None = None,
    c=DB,
    idempotency_key: str = Header(""),
):
    if collection not in ("numbers", "topics", "prototypes") or not r.name.strip():
        fail("Проверьте раздел")

    def run():
        field = "direction" if collection == "numbers" else "parent"
        if id:
            row = c.execute(
                f"update {collection} set name=%s,pos=%s where id=%s returning *",
                (r.name, r.pos, id),
            ).fetchone()
        else:
            row = c.execute(
                f"insert into {collection}(name,pos,{field}) values(%s,%s,%s) returning *",
                (r.name, r.pos, r.parent),
            ).fetchone()
        if not row:
            fail("Раздел не найден", 404)
        return row

    return once(c, idempotency_key, [collection, id, r.model_dump()], run)
