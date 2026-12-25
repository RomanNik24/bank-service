import { useState } from "react";
import { api, type Task } from "./api";
import { Card } from "./Card";

type Entry = Pick<Task, "version" | "status" | "body"> & { updated: string };
const statuses: Record<string, string> = {
  draft: "Черновик",
  published: "Опубликовано",
  archived: "Архив",
  trash: "Корзина",
};
export function History({
  task,
  disabled,
  restore,
}: {
  task: Task;
  disabled: boolean;
  restore: (v: number) => void;
}) {
  const [rows, setRows] = useState<Entry[]>();
  const [preview, setPreview] = useState<Task>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const path = "/admin/tasks/" + task.id + "/history";
  async function load(version?: number) {
    setError("");
    setLoading(true);
    try {
      if (version) setPreview(await api<Task>(path + "/" + version));
      else setRows(await api<Entry[]>(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !rows) load();
      }}
    >
      <summary>История изменений</summary>
      {error && <p role="alert">{error}</p>}
      {loading && <p>Загрузка…</p>}
      {rows?.length === 0 && <p>Это первая сохранённая версия.</p>}
      <div style={{ maxHeight: 230, overflow: "auto" }}>
        {rows?.map((row) => (
          <button
            type="button"
            className="branch"
            key={row.version}
            disabled={loading}
            onClick={() => load(row.version)}
          >
            Версия {row.version} · {statuses[row.status]} ·{" "}
            {new Date(row.updated).toLocaleString("ru-RU")} · {row.body}
          </button>
        ))}
      </div>
      {preview && (
        <section>
          <h3>Версия {preview.version}</h3>
          <Card key={preview.version} t={preview} preview />
          <p>Основание использования · {preview.note}</p>
          <button
            disabled={disabled || loading}
            onClick={() =>
              confirm(
                "Вернуть выбранную версию в черновики? Текущая версия останется в истории, публичная ссылка закроется.",
              ) && restore(preview.version)
            }
          >
            Вернуть эту версию в черновики
          </button>
        </section>
      )}
    </details>
  );
}
