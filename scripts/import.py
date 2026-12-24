"""Проверка и загрузка пакета через API, без ключей хранилища."""

import subprocess
import argparse, os, json, hashlib, sys
from pathlib import Path
import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.tasks import Record
from app.core import root

root = Path(os.getenv("BANK_LOG_DIR", root))
parser = argparse.ArgumentParser()
parser.add_argument("file", type=Path)
parser.add_argument("--apply", action="store_true")
args = parser.parse_args()
endpoint = os.getenv("BANK_API", "http://127.0.0.1:58200") + "/api/v1"
if not endpoint.startswith(("https://", "http://127.0.0.1:")):
    raise SystemExit("Требуется HTTPS")
items = [
    Record.model_validate(x)
    for x in json.loads(args.file.read_text(encoding="utf-8-sig"))
]
with httpx.Client(base_url=endpoint, timeout=20) as client:
    ids = {
        x["id"] for x in client.get("catalog").raise_for_status().json()["prototypes"]
    }
    batch = {}
    for item in items:
        if item.prototype not in ids or item.version or item.attachments:
            raise SystemExit("Нужен существующий прототип, без версии и вложений")
        data = item.model_dump()
        key = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
        batch[key] = data
    subprocess.run(
        ["node", str(Path(__file__).resolve().parents[1] / "frontend/validate.mjs")],
        input=json.dumps(list(batch.values())).encode(),
        check=True,
    )
    print(f"Всего {len(items)}, уникальных {len(batch)}")
    if args.apply:
        token = os.getenv("BANK_TOKEN") or (
            os.getenv("LOCAL_OWNER")
            if endpoint == "http://127.0.0.1:58200/api/v1"
            else None
        )
        if not token:
            raise SystemExit("Нет BANK_TOKEN")
        root.mkdir(exist_ok=True)
        for key, data in batch.items():
            r = client.post(
                "admin/tasks",
                json=data,
                headers={
                    "Authorization": "Bearer " + token,
                    "Idempotency-Key": "import-" + key,
                },
            )
            with (root / "imports.jsonl").open("a") as log:
                print(
                    json.dumps(
                        {
                            "digest": key,
                            "status": r.status_code,
                            "id": r.json().get("id") if r.is_success else None,
                        }
                    ),
                    file=log,
                )
            print(r.raise_for_status().json())
