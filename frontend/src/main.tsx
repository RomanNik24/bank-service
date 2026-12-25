import { createRoot } from "react-dom/client";
import { useEffect, useState, lazy, Suspense, Fragment } from "react";
import { api, params, type Tree, type Task } from "./api";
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
const chosen =
  (query.has("direction") && direction !== "all") || !!id || !!query.get("q");
const collection = query.get("collection") || "";
const showFeed = !!(
  topic ||
  prototype ||
  collection ||
  query.has("all") ||
  query.get("q") ||
  query.has("page")
);
const all = href(direction, number) + "&all=1";
const sources: Record<string, string> = {
  past: (direction.startsWith("oge") ? "ОГЭ" : "ЕГЭ") + " прошлых лет",
  fipi: "Банк ФИПИ",
  book: "Сборники",
  statgrad: "СтатГрад и ЕГКР",
  author: "Авторские задачи",
};
function App() {
  const [dark, toggle] = useState(localStorage.theme === "dark"),
    [tree, setTree] = useState<Tree>(),
    [data, setData] = useState<{ items: Task[]; total: number }>(),
    [error, fail] = useState("");
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = document.documentElement.dataset.theme;
  }, [dark]);
  useEffect(() => {
    api<Tree>("/catalog")
      .then(setTree)
      .catch((e) => fail(e.message));
    if (admin) return;
    if (!id && !showFeed) {
      setData({ items: [], total: 0 });
      return;
    }
    const load = id
      ? api<Task>("/tasks/" + id).then((t) => ({ items: [t], total: 1 }))
      : api<{ items: Task[]; total: number }>(
          "/tasks?" + params({ direction }, location.search),
        );
    load.then(setData).catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    if (!tree || !data || id) return;
    if (location.hash.startsWith("#unit"))
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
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
  const subject = tree?.directions.find((d) => d.code === direction);
  return (
    <>
      <header>
        <div className="bar">
          <a className="brand" href="/">
            <b>∑</b> Bank Service
          </a>
          {!admin && (
            <form action="/catalog">
              <input
                type="hidden"
                name="direction"
                value={chosen && !id ? direction : "all"}
              />
              <input
                aria-label="Поиск"
                name="q"
                maxLength={200}
                defaultValue={query.get("q") || ""}
                placeholder="ID, условие, источник или тег"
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
          <section className="picker">
            <div className="trail">
              <a href="/">Предметы</a>
              {chosen && direction !== "all" && (
                <>
                  {" "}
                  / <a href={href(direction)}>{subject?.name}</a>
                </>
              )}
              {n && (
                <>
                  {" "}
                  /{" "}
                  <a href={href(direction, number) + "#unit" + number}>
                    №{n.pos}. {n.name}
                  </a>
                </>
              )}
            </div>
            {!chosen ? (
              <>
                <h1>Выберите предмет</h1>
                {["ЕГЭ", "ОГЭ"].map((exam) => (
                  <section key={exam}>
                    <h2>{exam}</h2>
                    <div className="choices subjects">
                      {tree.directions
                        .filter((d) => d.name.startsWith(exam))
                        .map((d) => (
                          <a key={d.code} href={href(d.code)}>
                            <b>{d.name.includes("Информатика") ? "01" : "∑"}</b>
                            <span>
                              {d.name.slice(6)}
                              <small>
                                {d.total}{" "}
                                {d.total % 10 === 1 && d.total % 100 !== 11
                                  ? "задача"
                                  : d.total % 10 >= 2 &&
                                      d.total % 10 <= 4 &&
                                      !(
                                        d.total % 100 >= 12 &&
                                        d.total % 100 <= 14
                                      )
                                    ? "задачи"
                                    : "задач"}
                              </small>
                            </span>
                            ↗
                          </a>
                        ))}
                    </div>
                  </section>
                ))}
              </>
            ) : !showFeed ? (
              <>
                <h1>{subject?.name}</h1>
                <h2>Выберите задание</h2>
                {tree.numbers
                  .filter((x) => x.direction === direction)
                  .map((row) => (
                    <div className="unit" key={row.id}>
                      <a
                        id={"unit" + row.id}
                        aria-expanded={number === row.id}
                        href={
                          href(
                            direction,
                            number === row.id ? undefined : row.id,
                          ) +
                          "#unit" +
                          row.id
                        }
                      >
                        <b>№{row.pos}</b>
                        <span>{row.name}</span>
                        <small>{row.total}</small>
                        {number === row.id ? "−" : "+"}
                      </a>
                      {number === row.id && (
                        <div className="inside">
                          <a href={all}>Все задачи №{row.pos} →</a>
                          <h3>По источнику</h3>
                          <div className="choices">
                            {Object.entries(sources).map(([key, title]) => (
                              <a key={key} href={all + "&collection=" + key}>
                                {title} →
                              </a>
                            ))}
                          </div>
                          <h3>По теме</h3>
                          {tree.topics
                            .filter((x) => x.parent === number)
                            .map((x) => (
                              <div key={x.id}>
                                <a
                                  className="branch"
                                  href={href(direction, number, x.id)}
                                >
                                  {x.name}
                                  <small>{x.total}</small>
                                </a>
                                {tree.prototypes
                                  .filter((y) => y.parent === x.id)
                                  .map((y) => (
                                    <a
                                      className="branch indent"
                                      key={y.id}
                                      href={href(direction, number, x.id, y.id)}
                                    >
                                      {y.name} →
                                    </a>
                                  ))}
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  ))}
              </>
            ) : (
              <section>
                <h1 id="feed">
                  {query.get("q")
                    ? "Результаты поиска"
                    : sources[collection] ||
                      p?.name ||
                      t?.name ||
                      n?.name ||
                      subject?.name}{" "}
                  <small>{data.total}</small>
                </h1>
                {query.get("q") && (
                  <div className="line">
                    <a href={direction === "all" ? "/" : href(direction)}>
                      Сбросить поиск
                    </a>
                    {direction !== "all" && (
                      <a
                        href={
                          "/catalog?" +
                          params({ direction: "all", q: query.get("q") || "" })
                        }
                      >
                        Искать по всем предметам
                      </a>
                    )}
                  </div>
                )}
                {n && (
                  <div className="line">
                    <a href={href(direction, number) + "#unit" + number}>
                      ← Темы и источники
                    </a>
                    <a href={all}>Все задачи №{n.pos}</a>
                  </div>
                )}
                {!data.total && (
                  <article>
                    {query.get("q")
                      ? "По запросу ничего не найдено."
                      : "Пока нет задач."}{" "}
                    {collection === "fipi" && (
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={
                          "https://fipi.ru/" +
                          (direction.startsWith("oge") ? "oge" : "ege") +
                          "/otkrytyy-bank-zadaniy-" +
                          (direction.startsWith("oge") ? "oge" : "ege")
                        }
                      >
                        Открыть банк ФИПИ ↗
                      </a>
                    )}{" "}
                    {n && (
                      <a href={all + "&collection=author"}>Авторские задачи</a>
                    )}
                  </article>
                )}
                {prototype > 0 && (
                  <a href={"/admin?prototype=" + prototype}>Добавить задачу</a>
                )}
                {data.items.map((row, i) => (
                  <Fragment key={row.id}>
                    {data.items[i - 1]?.prototype !== row.prototype && (
                      <h3>
                        {direction === "all" &&
                          tree.directions.find((d) => d.code === row.direction)
                            ?.name + " · "}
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
            )}
          </section>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
