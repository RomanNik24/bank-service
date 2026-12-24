import { createRoot } from "react-dom/client";
import { useEffect, useState, lazy, Suspense, Fragment } from "react";
import { api, params, type Tree, type Task, type NodeRow } from "./api";
import { Card } from "./Card";
import "./style.css";
const Admin = lazy(() => import("./Admin"));
const query = new URLSearchParams(location.search);
const direction = query.get("direction") || "profile",
  number = Number(query.get("number")),
  topic = Number(query.get("topic")),
  prototype = Number(query.get("prototype")),
  page = Number(query.get("page")) || 1;
const id = location.pathname.match(/^\/tasks\/(\d+)$/)?.[1],
  admin = location.pathname === "/admin";
function href(d: string, n?: number, t?: number, p?: number) {
  return (
    "/catalog?" + params({ direction: d, number: n, topic: t, prototype: p })
  );
}
function App() {
  const [dark, toggle] = useState(localStorage.theme === "dark"),
    [tree, setTree] = useState<Tree>(),
    [data, setData] = useState<{ items: Task[]; total: number }>(),
    [error, fail] = useState(""),
    [menu, open] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = document.documentElement.dataset.theme;
  }, [dark]);
  useEffect(() => {
    api<Tree>("/catalog")
      .then(setTree)
      .catch((e) => fail(e.message));
    if (admin) return;
    const load = id
      ? api<Task>("/tasks/" + id).then((t) => ({ items: [t], total: 1 }))
      : api<{ items: Task[]; total: number }>(
          "/tasks?" + params({ direction }, location.search),
        );
    load.then(setData).catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    if (!tree || !data || id) return;
    const key = "scroll" + location.search;
    if (
      (
        performance.getEntriesByType(
          "navigation",
        )[0] as PerformanceNavigationTiming
      )?.type === "back_forward"
    )
      requestAnimationFrame(() => scrollTo(0, Number(sessionStorage[key])));
    else if (location.hash === "#feed")
      document.getElementById("feed")?.focus();
    window.addEventListener(
      "pagehide",
      () => (sessionStorage[key] = String(scrollY)),
    );
  }, [tree, data]);
  const item = data?.items[0],
    n = tree?.numbers.find((r) => r.id === number),
    t = tree?.topics.find((r) => r.id === topic),
    p = tree?.prototypes.find((r) => r.id === prototype);
  function branch(row: NodeRow, url: string, active: boolean, label: string) {
    return (
      <a
        className="branch"
        aria-current={active ? "page" : undefined}
        href={url + "#feed"}
      >
        {label}
        <small>{row.total}</small>
      </a>
    );
  }
  return (
    <>
      <header>
        <div className="bar">
          <a className="brand" href="/">
            <b>∑</b> Bank Service
          </a>
          {!admin && (
            <form action="/catalog">
              <input type="hidden" name="direction" value={direction} />
              <input
                aria-label="Поиск"
                name="q"
                maxLength={200}
                defaultValue={query.get("q") || ""}
                placeholder="Поиск по ID, условию или источнику"
              />
            </form>
          )}
          <button aria-label="Сменить тему" onClick={() => toggle(!dark)}>
            {dark ? "☀" : "☾"}
          </button>
          <a href={admin ? "/" : "/admin"}>
            {admin ? "Каталог" : "Управление"}
          </a>
        </div>
      </header>
      <main>
        {error ? (
          <section role="alert">
            {error} <button onClick={() => location.reload()}>Повторить</button>{" "}
            <a href="/">В каталог</a>
          </section>
        ) : !tree ? (
          <p>Загрузка…</p>
        ) : admin ? (
          <Suspense fallback="Загрузка…">
            <Admin tree={tree} />
          </Suspense>
        ) : !data ? (
          <p>Загрузка…</p>
        ) : id && item ? (
          <section className="single">
            <a
              href={href(
                item.direction,
                item.number,
                item.topic,
                item.prototype,
              )}
            >
              ← №{item.num} · {item.theme} / {item.kind}
            </a>
            <Card t={item} />
          </section>
        ) : (
          <>
            <nav>
              {tree.directions.map((d) => (
                <a
                  key={d.code}
                  aria-current={direction === d.code ? "page" : undefined}
                  href={href(d.code)}
                >
                  {d.name} <small>{d.total}</small>
                </a>
              ))}
            </nav>
            <div className="layout">
              <button
                className="mobile"
                aria-expanded={menu}
                onClick={() => open(!menu)}
              >
                Выбрать тему
              </button>
              <aside className={menu ? "visible" : ""}>
                <h2>Задания</h2>
                {tree.numbers
                  .filter((r) => r.direction === direction)
                  .map((r) => (
                    <div key={r.id}>
                      {branch(
                        r,
                        href(direction, r.id),
                        number === r.id && !topic,
                        r.pos + ". " + r.name,
                      )}
                      {number === r.id &&
                        tree.topics
                          .filter((x) => x.parent === r.id)
                          .map((x) => (
                            <div className="indent" key={x.id}>
                              {branch(
                                x,
                                href(direction, number, x.id),
                                topic === x.id && !prototype,
                                x.name,
                              )}
                              {tree.prototypes
                                .filter((y) => y.parent === x.id)
                                .map((y) => (
                                  <div className="indent" key={y.id}>
                                    {branch(
                                      y,
                                      href(direction, number, x.id, y.id),
                                      prototype === y.id,
                                      y.name,
                                    )}
                                  </div>
                                ))}
                            </div>
                          ))}
                    </div>
                  ))}
              </aside>
              <section>
                <small>
                  {n ? (
                    <a href={href(direction, number)}>
                      Все задания №{n.pos} · {n.name}
                    </a>
                  ) : (
                    "Каталог заданий"
                  )}{" "}
                  {t && " / " + t.name}
                </small>
                <h1 id="feed" tabIndex={-1}>
                  {query.get("q")
                    ? "Результаты поиска"
                    : p?.name ||
                      t?.name ||
                      n?.name ||
                      tree.directions.find((d) => d.code === direction)
                        ?.name}{" "}
                  <small>{data.total}</small>
                </h1>
                {!data.total && (
                  <article>
                    Пока нет задач.{" "}
                    <a href={href(direction, topic ? number : undefined)}>
                      Назад к {topic ? "номеру" : "направлению"}
                    </a>
                  </article>
                )}
                {prototype > 0 && (
                  <a href={"/admin?prototype=" + prototype}>Добавить задачу</a>
                )}
                {data.items.map((row, i) => (
                  <Fragment key={row.id}>
                    {data.items[i - 1]?.prototype !== row.prototype && (
                      <h3>
                        №{row.num} · {row.theme} / {row.kind}
                      </h3>
                    )}
                    <Card t={row} />
                  </Fragment>
                ))}
                <div className="line">
                  {[-1, 1].map(
                    (s) =>
                      page + s > 0 &&
                      (page + s - 1) * 20 < data.total && (
                        <a
                          key={s}
                          href={
                            "/catalog?" +
                            params({ page: page + s }, location.search) +
                            "#feed"
                          }
                        >
                          {s < 0 ? "← Назад" : "Далее →"}
                        </a>
                      ),
                  )}
                  {data.total > 20 && (
                    <span>
                      {page} / {Math.ceil(data.total / 20)}
                    </span>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
