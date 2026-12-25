"""Локальная нагрузка через ASGI с настоящей временной PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from math import ceil
from fixtures import isolated, app, core
from fastapi.testclient import TestClient

with isolated(), TestClient(app) as client:
    with core.pool().connection() as c:
        c.execute("""insert into tasks(prototype,data,status)
        select 1,data || jsonb_build_object('body','Треугольник '||i||' '||repeat('Найдите площадь фигуры. ',5)
        ||case when i%100=0 then ' редкиймаркер' else '' end,'difficulty',1+i%3),'published'
        from tasks cross join generate_series(1,99979) i where id=1""")
        c.execute("analyze tasks")
    cases = [
        ("catalog", 100000),
        ("tasks?direction=profile", 100000),
        ("tasks?direction=profile&q=редкиймарк", 999),
        ("tasks?direction=profile&q=№521", 1),
    ]

    def read(job):
        path, expected = job
        start = perf_counter()
        response = client.get("/api/v1/" + path)
        response.raise_for_status()
        result = response.json()
        count = (
            result["directions"][0]["total"] if path == "catalog" else result["total"]
        )
        assert count == expected, (path, count)
        return (perf_counter() - start) * 1000

    with ThreadPoolExecutor(20) as executor:
        for case in cases:
            read(case)
            times = sorted(executor.map(read, [case] * 100))
            print(
                case[0].encode("ascii", "backslashreplace"),
                "p50/p95/max ms",
                *[round(times[ceil(p * len(times)) - 1]) for p in (0.5, 0.95, 1)],
                flush=True,
            )
