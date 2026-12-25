import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import math from "remark-math";
import gfm from "remark-gfm";
import katex from "rehype-katex";
import "katex/dist/katex.min.css";
import { base, levels, token, type Task, type FileRow } from "./api";
function Asset({ f, preview }: { f: FileRow; preview: boolean }) {
  const url = base + "/files/" + f.id;
  const [src, set] = useState(preview ? "" : url);
  useEffect(() => {
    if (!preview) return;
    let alive = true,
      obj = "";
    fetch(url, { headers: { Authorization: "Bearer " + token } })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.blob();
      })
      .then((b) => {
        if (alive) set((obj = URL.createObjectURL(b)));
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [url, preview]);
  return f.mime.startsWith("image/") ? (
    <img src={src || undefined} alt={f.description} />
  ) : (
    <a className="download" href={src || undefined} download={f.name}>
      ↓ {f.name}
    </a>
  );
}
export function Card({ t, preview = false }: { t: Task; preview?: boolean }) {
  const [copy, set] = useState("");
  const url = location.origin + "/tasks/" + t.id;
  function block(k: "body" | "solution" | "answer") {
    const files = t.files.filter(
      (f) => f.section === k && t.attachments.includes(f.id),
    );
    return (
      <div className="text">
        <Markdown
          skipHtml
          remarkPlugins={[math, gfm]}
          rehypePlugins={[katex]}
          components={{
            img: ({ src }) => {
              const f = files.find((f) => src === "/api/v1/files/" + f.id);
              return f ? <Asset f={f} preview={preview} /> : null;
            },
            a: ({ children, href }) => {
              const attachment = files.find(
                (f) => href === "/api/v1/files/" + f.id,
              );
              if (attachment) return <Asset f={attachment} preview={preview} />;
              return href?.startsWith("https://") ? (
                <a href={href} rel="noreferrer" target="_blank">
                  {children}
                </a>
              ) : (
                <>{children}</>
              );
            },
          }}
        >
          {t[k]}
        </Markdown>
        {files
          .filter((f) => !t[k].includes("](/api/v1/files/" + f.id + ")"))
          .map((f) => (
            <Asset key={f.id} f={f} preview={preview} />
          ))}
      </div>
    );
  }
  return (
    <article>
      <div className="line">
        <strong>
          {preview ? "Предпросмотр" : <a href={url}>Задача №{t.id}</a>}
        </strong>
        <span className={"level l" + t.difficulty}>{levels[t.difficulty]}</span>
        <small>{t.year}</small>
        {t.status === "archived" && <small>Архив</small>}
        {!preview && (
          <button
            className="copy"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                set("Скопировано");
              } catch {
                set(url);
              }
            }}
          >
            {copy === "Скопировано" ? copy : "Скопировать ссылку"}
          </button>
        )}
      </div>
      {copy === url && (
        <input
          aria-label="Ссылка"
          value={url}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      )}
      {block("body")}
      <div className="actions">
        {(["answer", "solution"] as const).map((k) => (
          <details key={k}>
            <summary>{k === "answer" ? "Ответ" : "Решение"}</summary>
            {block(k)}
          </details>
        ))}
      </div>
      <footer>
        {t.link.startsWith("https://") ? (
          <a href={t.link} target="_blank" rel="noreferrer">
            {t.source} ↗
          </a>
        ) : (
          t.source
        )}{" "}
        {t.tags.map((s) => (
          <span key={s}> #{s}</span>
        ))}
      </footer>
    </article>
  );
}
