import { useEffect, useState, useRef } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  api,
  login,
  levels,
  Problem,
  type Tree,
  type Task,
  type FileRow,
} from "./api";
import { History } from "./History";
import { Card } from "./Card";
const env = import.meta.env;
const auth = env.VITE_SUPABASE_URL
  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
  : null;
const empty: Task = {
  direction: "",
  number: 0,
  topic: 0,
  num: 0,
  title: "",
  theme: "",
  kind: "",
  id: 0,
  version: 0,
  prototype: Number(new URLSearchParams(location.search).get("prototype")),
  source: "",
  year: "",
  body: "",
  solution: "",
  answer: "",
  tags: [],
  note: "",
  difficulty: 0,
  attachments: [],
  files: [],
  status: "draft",
  link: "",
  original: false,
};
const labels = {
  draft: "Черновик",
  trash: "Корзина",
  published: "Опубликовано",
  archived: "Архив",
};
export default function Admin({ tree }: { tree: Tree }) {
  const [ready, setReady] = useState(false),
    [rows, list] = useState<Task[]>([]),
    [t, set] = useState<Task>(empty),
    [msg, say] = useState(""),
    [errors, errorsSet] = useState<Record<string, string>>({}),
    [dirty, mark] = useState(false),
    [busy, lock] = useState(false),
    [status, filter] = useState(""),
    [page, move] = useState(1),
    [kind, choose] = useState<"numbers" | "topics" | "prototypes">("numbers"),
    [edit, pick] = useState(0),
    [section, select] = useState("body");
  const [previewOnly, showPreview] = useState(false);
  useEffect(() => {
    if (!auth) return;
    const { data } = auth.auth.onAuthStateChange((event, session) => {
      if (session) login(session.access_token);
      if (event === "SIGNED_OUT") login("");
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const editing = useRef(0);
  const trashed = t.status === "trash";
  const path = "/admin/tasks";
  async function refresh() {
    list(
      await api<Task[]>(
        path +
          "?q=" +
          encodeURIComponent(search) +
          "&status=" +
          status +
          "&page=" +
          page,
      ),
    );
    setReady(true);
  }
  async function run(fn: () => Promise<void>) {
    if (busy || saving) return;
    lock(true);
    say("");
    errorsSet({});
    try {
      await fn();
    } catch (e) {
      if (e instanceof Problem) errorsSet(e.fields);
      say((e as Error).message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    if (ready) run(refresh);
  }, [status, page, search]);
  useEffect(() => {
    if (
      !ready ||
      busy ||
      saving ||
      failed ||
      !dirty ||
      !t.prototype ||
      t.status !== "draft"
    )
      return;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        await save(true);
      } catch (e) {
        setFailed(true);
        say("Автосохранение приостановлено. " + (e as Error).message);
      } finally {
        setSaving(false);
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [t, ready, dirty, busy, saving, failed]);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function update(p: Partial<Task>) {
    if (!busy && !saving) say("");
    editing.current++;
    setFailed(false);
    set({ ...t, ...p });
    mark(true);
  }
  function discard() {
    return !dirty || confirm("Отменить несохранённые изменения?");
  }
  async function read(id: number) {
    setFailed(false);
    set(await api<Task>(path + "/" + id));
    mark(false);
  }
  async function save(auto = false) {
    const change = editing.current;
    const {
      prototype,
      source,
      year,
      body,
      solution,
      answer,
      tags,
      note,
      difficulty,
      attachments,
      link,
      original,
      version,
    } = t;
    const r = await api<Task & { duplicate: boolean }>(
      path + (t.id ? "/" + t.id : ""),
      t.id ? "PATCH" : "POST",
      {
        prototype,
        source,
        year,
        body,
        solution,
        answer,
        tags,
        note,
        difficulty,
        attachments,
        link,
        original,
        version,
      },
    );
    set((current) => ({ ...current, ...r }));
    mark(change !== editing.current);
    setFailed(false);
    if (auto) {
      say(
        change === editing.current
          ? r.duplicate
            ? "Черновик сохранён автоматически. Такая ссылка уже есть"
            : "Черновик сохранён автоматически"
          : "Есть новые изменения",
      );
      await refresh();
      return r;
    }
    say(r.duplicate ? "Сохранено. Такая ссылка уже есть" : "Сохранено");
    await refresh();
    return r;
  }
  async function transition(action: string) {
    const r = dirty || !t.id ? await save() : t;
    await api(path + "/" + r.id + "/" + action, "POST", { version: r.version });
    await read(r.id);
    await refresh();
    say("Статус изменён");
  }
  async function operate(action: string, revision?: number) {
    const result = await api<{ id: number }>(
      path + "/" + t.id + "/" + action,
      "POST",
      { version: t.version, revision },
    );
    await read(result.id);
    await refresh();
    say(
      action === "trash"
        ? "Задача в корзине"
        : action === "duplicate"
          ? "Создана копия в черновиках"
          : "Восстановлено в черновики",
    );
  }
  function upload(file: File) {
    if (trashed || saving) return;
    const desc = file.type.startsWith("image/")
      ? prompt("Описание изображения")
      : "";
    if (desc === null) return;
    run(async () => {
      const r = t.id ? t : await save();
      const data = new FormData();
      data.append("file", file);
      data.append("description", desc);
      data.append("section", section);
      const f = await api<FileRow>(path + "/" + r.id + "/files", "POST", data);
      set({
        ...t,
        ...r,
        files: [...t.files, f],
        attachments: [...t.attachments, f.id],
      });
      setFailed(false);
      mark(true);
      say("Файл загружен. Сохраните изменения для привязки.");
    });
  }
  if (!ready)
    return (
      <form
        className="single panel"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          run(async () => {
            const password = String(fd.get("password"));
            if (auth) {
              const { data, error } = await auth.auth.signInWithPassword({
                email: String(fd.get("email")),
                password,
              });
              if (error) throw error;
              login(data.session.access_token);
            } else login(password);
            await refresh();
          });
        }}
      >
        <h1>Управление банком</h1>
        {auth && (
          <label>
            Почта
            <input type="email" name="email" required />
          </label>
        )}
        <label>
          {auth ? "Пароль" : "Локальный ключ"}
          <input type="password" name="password" required />
        </label>
        <button disabled={busy}>Войти</button>
        <p role="alert">{msg}</p>
      </form>
    );
  const parent =
    kind === "numbers"
      ? tree.directions
      : kind === "topics"
        ? tree.numbers
        : tree.topics;
  const selected = tree[kind].find((x) => x.id === edit);
  function field(
    k: "body" | "solution" | "answer" | "year" | "source" | "link" | "note",
    label: string,
  ) {
    return (
      <label>
        {label}
        {["body", "solution", "answer"].includes(k) ? (
          <>
            <div className="line">
              {[
                ["Жирный", "**текст**"],
                ["Формула", "$x^2$"],
                ["Код", "\n~~~\nкод\n~~~\n"],
                ["Таблица", "\n| A | B |\n|---|---|\n| 1 | 2 |\n"],
              ].map(([title, value]) => (
                <button
                  key={title}
                  onClick={() => {
                    const el = document.getElementById(
                      k,
                    ) as HTMLTextAreaElement;
                    el.setRangeText(
                      value,
                      el.selectionStart,
                      el.selectionEnd,
                      "end",
                    );
                    update({ [k]: el.value });
                    el.focus();
                  }}
                >
                  {title}
                </button>
              ))}
            </div>
            <textarea
              id={k}
              rows={k === "answer" ? 2 : 5}
              value={t[k]}
              onChange={(e) => update({ [k]: e.target.value })}
            />
          </>
        ) : (
          <input
            value={t[k]}
            onChange={(e) => update({ [k]: e.target.value })}
          />
        )}
        <em>{errors[k]}</em>
      </label>
    );
  }
  return (
    <>
      <div className="line">
        <h1>Управление</h1>
        <button
          disabled={busy || saving}
          onClick={() => {
            if (discard()) {
              login("");
              auth?.auth.signOut();
              setReady(false);
              setFailed(false);
              setSearch("");
              filter("");
              move(1);
              set(empty);
              mark(false);
            }
          }}
        >
          Выйти
        </button>
      </div>
      <details className="panel">
        <summary>Структура каталога</summary>
        <form
          key={kind + edit}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              await api(
                "/admin/" + kind + (edit ? "/" + edit : ""),
                edit ? "PATCH" : "POST",
                {
                  parent: edit
                    ? null
                    : kind === "numbers"
                      ? f.get("parent")
                      : Number(f.get("parent")),
                  name: f.get("name"),
                  pos: Number(f.get("pos")),
                },
              );
              if (!dirty) location.reload();
              else say("Сохранено. Обновите страницу после сохранения задачи.");
            });
          }}
        >
          <select
            aria-label="Раздел"
            value={kind}
            onChange={(e) => {
              choose(e.target.value as typeof kind);
              pick(0);
            }}
          >
            <option value="numbers">Номера</option>
            <option value="topics">Темы</option>
            <option value="prototypes">Прототипы</option>
          </select>
          <select
            aria-label="Запись"
            value={edit}
            onChange={(e) => pick(+e.target.value)}
          >
            <option value={0}>Создать</option>
            {tree[kind].map((x) => (
              <option key={x.id} value={x.id}>
                {x.id} · {x.name}
              </option>
            ))}
          </select>
          {!edit && (
            <select aria-label="Родитель" name="parent" required>
              {parent.map((x) => (
                <option key={x.code || x.id} value={x.code || x.id}>
                  {x.direction || x.id} {x.name}
                </option>
              ))}
            </select>
          )}
          <input
            name="name"
            required
            placeholder="Название"
            defaultValue={selected?.name}
          />
          <input
            name="pos"
            type="number"
            min={1}
            required
            placeholder="Номер или порядок"
            defaultValue={selected?.pos}
          />
          <button>Сохранить раздел</button>
        </form>
      </details>
      <details className="panel">
        <summary>Список задач</summary>
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(String(new FormData(e.currentTarget).get("q")));
            move(1);
          }}
        >
          <input
            name="q"
            maxLength={200}
            aria-label="Поиск в управлении"
            placeholder="ID, начало слова, источник или тег"
          />
          <button disabled={busy || saving}>Найти</button>
        </form>
        <select
          disabled={busy || saving}
          aria-label="Статус"
          value={status}
          onChange={(e) => {
            filter(e.target.value);
            move(1);
          }}
        >
          <option value="">Все, кроме корзины</option>
          {Object.entries(labels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        {rows.map((x) => (
          <button
            key={x.id}
            disabled={busy || saving}
            className="branch"
            onClick={() => discard() && run(() => read(x.id))}
          >
            №{x.id} · {x.body} · {labels[x.status as keyof typeof labels]}
          </button>
        ))}
        <button
          disabled={busy || saving || page === 1}
          onClick={() => move(page - 1)}
        >
          Назад
        </button>
        <button
          disabled={busy || saving || rows.length < 50}
          onClick={() => move(page + 1)}
        >
          Далее
        </button>
      </details>
      {t.id > 0 && (
        <div className="panel">
          <div className="line">
            <b>
              Задача №{t.id} · Версия {t.version}
            </b>
            {trashed ? (
              <button
                disabled={busy}
                onClick={() => run(() => operate("restore"))}
              >
                Восстановить в черновики
              </button>
            ) : (
              <>
                <button
                  disabled={busy || saving || dirty}
                  onClick={() => run(() => operate("duplicate"))}
                >
                  Дублировать
                </button>
                <button
                  disabled={busy || saving || dirty}
                  onClick={() =>
                    confirm(
                      "Переместить задачу в корзину? Ссылка станет недоступна.",
                    ) && run(() => operate("trash"))
                  }
                >
                  В корзину
                </button>
              </>
            )}
          </div>
          <div inert={busy || saving}>
            <History
              key={t.id + "-" + t.version}
              task={t}
              disabled={busy || dirty || saving || trashed}
              restore={(v) => run(() => operate("revert", v))}
            />
          </div>
        </div>
      )}
      {trashed && (
        <button
          disabled={busy}
          onClick={() => {
            set(empty);
            setFailed(false);
            say("");
            errorsSet({});
          }}
        >
          Новая задача
        </button>
      )}
      <output aria-live="polite">{saving ? "Сохраняем черновик…" : msg}</output>
      <fieldset
        disabled={busy || trashed}
        onPaste={(e) => {
          const f = e.clipboardData.files[0];
          if (f) {
            e.preventDefault();
            upload(f);
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]);
        }}
      >
        <fieldset className="line toolbar" disabled={saving}>
          <b>
            {labels[t.status as keyof typeof labels]} {t.id || ""}{" "}
            {dirty && "• Есть изменения"}
          </b>
          <button onClick={() => run(saveThen)}>Сохранить</button>
          {t.status !== "published" && (
            <button
              className="primary"
              onClick={() => run(() => transition("publish"))}
            >
              Опубликовать
            </button>
          )}
          {t.status !== "draft" && (
            <button onClick={() => run(() => transition("unpublish"))}>
              Снять с публикации
            </button>
          )}
          {t.status === "published" && (
            <button onClick={() => run(() => transition("archive"))}>
              В архив
            </button>
          )}
          {t.id > 0 && (
            <button onClick={() => discard() && run(() => read(t.id))}>
              Загрузить актуальную версию
            </button>
          )}
          <button
            onClick={() => {
              if (discard()) {
                setFailed(false);
                set({
                  ...empty,
                  prototype: t.prototype,
                  source: t.source,
                  year: t.year,
                });
                mark(false);
                say("");
                errorsSet({});
              }
            }}
          >
            Добавить ещё в этот прототип
          </button>
        </fieldset>
        <button className="mobile" onClick={() => showPreview(!previewOnly)}>
          {previewOnly ? "Редактировать" : "Предпросмотр"}
        </button>
        <div
          className={"editor " + (previewOnly ? "showPreview" : "showInput")}
        >
          <div className="panel">
            <label>
              Прототип
              <select
                disabled={!!t.id || saving}
                value={t.prototype}
                onChange={(e) => update({ prototype: +e.target.value })}
              >
                <option value={0}>Выберите прототип</option>
                {tree.prototypes.map((x) => {
                  const a = tree.topics.find((y) => y.id === x.parent),
                    n = tree.numbers.find((y) => y.id === a?.parent);
                  return (
                    <option value={x.id} key={x.id}>
                      {n?.direction} №{n?.pos} /{" "}
                      {(a as { label?: string })?.label || a?.name}{" "}
                      {a?.name === x.name ? "" : " / " + x.name}
                    </option>
                  );
                })}
              </select>
            </label>
            {field("body", "Условие")}
            {field("answer", "Ответ")}
            {field("solution", "Решение")}
            <label>
              Сложность
              <select
                value={t.difficulty}
                onChange={(e) => update({ difficulty: +e.target.value })}
              >
                {levels.map((x, i) => (
                  <option value={i} key={x}>
                    {x}
                  </option>
                ))}
              </select>
              <em>{errors.difficulty}</em>
            </label>
            {field("source", "Источник")}
            {field("year", "Год")}
            <label>
              <input
                type="checkbox"
                checked={t.original}
                onChange={(e) => update({ original: e.target.checked })}
              />{" "}
              Авторская задача
            </label>
            {field("link", "Ссылка HTTPS")}
            {field("note", "Основание использования · скрыто")}
            <label>
              Теги через запятую
              <input
                value={t.tags.join(",")}
                onChange={(e) => update({ tags: e.target.value.split(",") })}
              />
            </label>
            <select
              aria-label="Назначение файла"
              value={section}
              onChange={(e) => select(e.target.value)}
            >
              <option value="body">К условию</option>
              <option value="solution">К решению</option>
            </select>
            <input
              disabled={saving}
              aria-label="Вложение"
              type="file"
              onChange={(e) => {
                if (e.target.files?.[0]) upload(e.target.files[0]);
                e.target.value = "";
              }}
            />
            {t.files.map((f) => (
              <div key={f.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={t.attachments.includes(f.id)}
                    onChange={(e) =>
                      update({
                        attachments: e.target.checked
                          ? [...t.attachments, f.id]
                          : t.attachments.filter((id) => id !== f.id),
                      })
                    }
                  />
                  {f.name} · /api/v1/files/{f.id}
                </label>
                {!dirty && !t.attachments.includes(f.id) && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await api(
                          path + "/" + t.id + "/files/" + f.id,
                          "DELETE",
                        );
                        await read(t.id);
                      })
                    }
                  >
                    Удалить файл
                  </button>
                )}
              </div>
            ))}
          </div>
          <section>
            <Card preview t={t} />
          </section>
        </div>
      </fieldset>
    </>
  );
  async function saveThen() {
    await save();
  }
}
