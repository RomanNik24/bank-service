import io, os, uuid, zipfile, hashlib
from urllib.parse import quote
from pathlib import Path
import httpx
from fastapi import APIRouter, Depends, UploadFile, Form, Response, Header
from PIL import Image
from .core import DB, root, url, owner, fail, get, once

router = APIRouter()
auth = [Depends(owner)]
types = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "txt": "text/plain",
    "csv": "text/csv",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "ods": "application/vnd.oasis.opendocument.spreadsheet",
    "pdf": "application/pdf",
}


def validate(name, data, description):
    ext = Path(name).suffix.lower()[1:]
    mime = types.get(ext)
    if not mime or not data:
        fail("Недопустимый формат")
    try:
        if mime.startswith("image"):
            with Image.open(io.BytesIO(data)) as im:
                if (
                    im.format.lower() != mime[6:]
                    or im.width * im.height > 25000000
                    or not description.strip()
                ):
                    fail("Проверьте изображение и описание")
                im.verify()
        elif ext in ("txt", "csv"):
            if "\0" in data.decode("utf-8"):
                fail("Нужен текст UTF-8")
        elif ext == "pdf":
            if not data.startswith(b"%PDF-"):
                fail("Неверный PDF")
        else:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if (
                    "xl/workbook.xml" if ext == "xlsx" else "content.xml"
                ) not in z.namelist():
                    fail("Неверная таблица")
    except (
        OSError,
        ValueError,
        SyntaxError,
        zipfile.BadZipFile,
        Image.DecompressionBombError,
    ):
        fail("Файл повреждён")
    return mime


def storage(method, key, data=None):
    if url:
        secret = os.environ["SUPABASE_SERVICE_KEY"]
        try:
            r = httpx.request(
                method,
                url + "/storage/v1/object/bank/" + key,
                headers={
                    "apikey": secret,
                    "Authorization": "Bearer " + secret,
                    "Content-Type": "application/octet-stream",
                },
                content=data,
                timeout=20,
            )
            r.raise_for_status()
            return r.content
        except httpx.HTTPError:
            fail("Хранилище недоступно", 503)
    path = root / "files" / key
    if method == "POST":
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    elif method == "DELETE":
        path.unlink(missing_ok=True)
    else:
        return path.read_bytes()


@router.post("/admin/tasks/{id}/files", dependencies=auth, status_code=201)
def upload(
    id: int,
    file: UploadFile,
    section: str = Form("body"),
    description: str = Form(""),
    c=DB,
    idempotency_key: str = Header(""),
):
    if get(c, id, True, True)["status"] == "trash":
        fail("Сначала восстановите задачу", 409)
    data = file.file.read(20971521)
    if len(data) > 20971520:
        fail("Лимит 20 МБ", 413)
    if section not in ("body", "solution"):
        fail("Неверный раздел")
    name = Path(file.filename or "").name
    mime = validate(name, data, description)

    def run():
        if (
            c.execute(
                "select count(*) n from files where task=%s and not hidden", (id,)
            ).fetchone()["n"]
            >= 20
        ):
            fail("Лимит 20 файлов", 413)
        key = uuid.uuid4().hex
        storage("POST", key, data)
        return c.execute(
            "insert into files(task,key,name,mime,size,section,description) values(%s,%s,%s,%s,%s,%s,%s) returning id,name,mime,section,description",
            (id, key, name, mime, len(data), section, description),
        ).fetchone()

    return once(
        c,
        idempotency_key,
        [id, name, section, description, hashlib.sha256(data).hexdigest()],
        run,
    )


@router.delete("/admin/tasks/{id}/files/{fileId}", dependencies=auth)
def delete(id: int, fileId: int, c=DB):
    if get(c, id, True, True)["status"] == "trash":
        fail("Сначала восстановите задачу", 409)
    f = c.execute(
        "update files set hidden=true where id=%s and task=%s and not active returning key",
        (fileId, id),
    ).fetchone()
    if not f:
        fail("Сначала отвяжите файл", 409)
    # Старые версии сохраняют доступ к прикреплённым объектам.
    if not c.execute(
        "select 1 from revisions where task=%s and data->'attachments' @> %s::jsonb",
        (id, str(fileId)),
    ).fetchone():
        c.execute("delete from files where id=%s", (fileId,))
        if not c.execute("select 1 from files where key=%s", (f["key"],)).fetchone():
            storage("DELETE", f["key"])
    return {"id": fileId}


@router.get("/files/{id}")
@router.get("/admin/files/{id}", dependencies=auth)
def download(id: int, c=DB, authorization: str = Header("")):
    row = c.execute(
        "select files.*,status from files join tasks on tasks.id=task where files.id=%s",
        (id,),
    ).fetchone()
    if not row:
        fail("Нет файла", 404)
    if not row["active"] or row["status"] not in ("published", "archived"):
        if not authorization:
            fail("Нет файла", 404)
        owner(authorization)
    mode = "inline" if row["mime"].startswith("image/") else "attachment"
    return Response(
        storage("GET", row["key"]),
        media_type=row["mime"],
        headers={
            "Content-Disposition": mode + "; filename*=UTF-8''" + quote(row["name"])
        },
    )
