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
examples_extra = json.loads(
    (root / "data/geometry.json").read_text(encoding="utf-8-sig")
)


def add_example(c, prototype, example):
    if c.execute("select 1 from tasks where prototype=%s", (prototype,)).fetchone():
        return
    body, answer, solution, *reference = example
    record = Record(
        prototype=prototype,
        body=body,
        answer=answer,
        solution=solution,
        year="2026",
        difficulty=1,
        original=True,
        source="Bank Service · авторский пример",
        note="Учебный пример, составленный ИИ для каталога",
    )
    if reference:
        record.source, record.link, record.tags = reference
        record.note = "Авторская формулировка и решение с новыми данными. Ссылка ведёт на прототип."
    item = save(c, record)
    record.version = 1
    save(c, record, item["id"], "publish")


def add_catalog(c):
    references = json.loads(
        (root / "data/topic-references.json").read_text(encoding="utf-8-sig")
    )
    numbers = c.execute("select id,direction,pos from numbers").fetchall()
    for row in numbers:
        code = row["direction"]
        pos = row["pos"]
        if code == "oge" and pos <= 5:
            pos = 1
        items = references.get(code, {}).get(str(pos), [])
        for order, item in enumerate(items, 1):
            if item.get("source"):
                continue
            parent = row["id"]
            name = item["title"]
            if item.get("existing"):
                current = c.execute(
                    "select 1 from topics where parent=%s and name=%s",
                    (parent, item["existing"]),
                ).fetchone()
                if current:
                    continue
            topic = c.execute(
                "insert into topics(parent,pos,name) values(%s,%s,%s) on conflict do nothing returning id",
                (parent, order + 10, name),
            ).fetchone()
            if topic:
                c.execute(
                    "insert into prototypes(parent,pos,name) values(%s,1,%s)",
                    (topic["id"], name),
                )


with pool().connection() as c:
    c.execute("select pg_advisory_xact_lock(hashtext('bank.seed'))")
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

    examples = json.loads((root / "data/examples.json").read_text(encoding="utf-8-sig"))
    for code, rows in examples.items():
        assert len(rows) == len(catalog[code])
        for pos, example in enumerate(rows, 1):
            if not example:
                continue
            title, theme, kind = catalog[code][pos - 1]
            path = c.execute(
                "select prototype from paths where direction=%s and num=%s and title=%s and theme=%s and kind=%s",
                (code, pos, title, theme, kind),
            ).fetchone()
            if not path:
                continue
            add_example(c, path["prototype"], example)
    for theme, kind, example in examples_extra:
        branch = c.execute(
            "select number from paths where direction='profile' and num=1 and title='Планиметрия' limit 1"
        ).fetchone()
        if not branch:
            continue
        parent = branch["number"]
        c.execute(
            "insert into topics(parent,pos,name) values(%s,%s,%s) on conflict do nothing",
            (parent, 2 + examples_extra.index([theme, kind, example]), theme),
        )
        t = c.execute(
            "select id from topics where parent=%s and name=%s", (parent, theme)
        ).fetchone()["id"]
        c.execute(
            "insert into prototypes(parent,pos,name) values(%s,1,%s) on conflict do nothing",
            (t, kind),
        )
        prototype = c.execute(
            "select id from prototypes where parent=%s and name=%s", (t, kind)
        ).fetchone()["id"]
        add_example(c, prototype, example)
    add_catalog(c)
    print(
        c.execute("select count(*) numbers from numbers").fetchone(),
        c.execute("select count(*) tasks from tasks").fetchone(),
    )
pool().close()
