import { useState } from "react";
import { params, type Tree, type NodeRow } from "./api";
type Topic = NodeRow & { label?: string };
export function Topics({
  tree,
  number,
  direction,
}: {
  tree: Tree;
  number: number;
  direction: string;
}) {
  const [query, search] = useState("");
  const items: Topic[] = tree.topics.filter((x) => x.parent === number);
  const filtered = items.filter((x) =>
    (x.label || x.name).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const available = filtered.filter((x) => x.total > 0);
  const empty = filtered.filter((x) => !x.total);
  function links(rows: Topic[]) {
    return (
      <div className="topic-links">
        {rows.map((x) => (
          <a
            key={x.id}
            href={"/catalog?" + params({ direction, number, topic: x.id })}
          >
            {x.label || x.name}
            <small>{x.total}</small>
          </a>
        ))}
      </div>
    );
  }
  return (
    <section className="local-topics">
      <h3>Темы</h3>
      {items.length > 8 && (
        <input
          type="search"
          aria-label="Найти тему"
          placeholder="Найти тему"
          value={query}
          onChange={(event) => search(event.target.value)}
        />
      )}
      {links(available)}
      {!!empty.length && (
        <details open={!!query}>
          <summary>Темы без задач · {empty.length}</summary>
          {links(empty)}
        </details>
      )}
      {!filtered.length && (
        <p role="status">
          Таких тем нет.{" "}
          <button onClick={() => search("")}>Сбросить поиск</button>
        </p>
      )}
    </section>
  );
}
