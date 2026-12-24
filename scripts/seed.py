import json, sys, os
from pathlib import Path
import psycopg
from psycopg.conninfo import conninfo_to_dict

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
from app.tasks import Record, save
from app.core import pool

if conninfo_to_dict(os.environ["DATABASE_URL"])["host"] not in (
    "localhost",
    "127.0.0.1",
):
    raise SystemExit("Только локальная база")
catalog = json.loads((root / "data/2027.json").read_text(encoding="utf-8-sig"))
with pool().connection() as c:
    for code, rows in catalog.items():
        for i, (title, theme, kind) in enumerate(rows, 1):
            n = c.execute(
                "insert into numbers(direction,pos,name) values(%s,%s,%s) on conflict do nothing returning id",
                (code, i, title),
            ).fetchone()
            if not n:
                continue
            t = c.execute(
                "insert into topics(parent,pos,name) values(%s,1,%s) returning id",
                (n["id"], theme),
            ).fetchone()
            p = c.execute(
                "insert into prototypes(parent,pos,name) values(%s,1,%s) returning id",
                (t["id"], kind),
            ).fetchone()["id"]
            if code == "profile" and i == 1:
                for a, b, h in [(12, 35, 37), (28, 45, 53)]:
                    assert a * a + b * b == h * h
                    r = Record(
                        prototype=p,
                        body=f"В прямоугольном треугольнике $ABC$ угол $C$ прямой. Известно, что $AB={h}$, $AC={a}$. Найдите длину стороны $BC$.",
                        answer=str(b),
                        solution=f"По теореме Пифагора $BC^2=AB^2-AC^2={h}^2-{a}^2={b * b}$. Длина положительна, поэтому $BC={b}$.",
                        difficulty=1,
                        year="2026",
                        original=True,
                        source="Bank Service · авторский пример",
                        note="Составлено ИИ для проекта, числовое равенство проверено при загрузке.",
                        tags=["Геометрия"],
                    )
                    item = save(c, r)
                    r.version = 1
                    save(c, r, item["id"], "publish")
    print(
        c.execute("select count(*) numbers from numbers").fetchone(),
        c.execute("select count(*) tasks from tasks").fetchone(),
    )
pool().close()
