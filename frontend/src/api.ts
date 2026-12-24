export const base = (import.meta.env.VITE_API_URL || "") + "/api/v1";
export const levels = ["Сложность", "Лёгкая", "Средняя", "Сложная"];
export type NodeRow = {
  id: number;
  name: string;
  pos: number;
  total: number;
  parent: number;
  direction: string;
  code: string;
};
export type Tree = Record<
  "directions" | "numbers" | "topics" | "prototypes",
  NodeRow[]
>;
export type FileRow = {
  id: number;
  name: string;
  mime: string;
  section: string;
  description: string;
};
export type Task = {
  id: number;
  version: number;
  prototype: number;
  direction: string;
  number: number;
  topic: number;
  num: number;
  title: string;
  theme: string;
  kind: string;
  body: string;
  answer: string;
  solution: string;
  source: string;
  year: string;
  link: string;
  note: string;
  original: boolean;
  difficulty: number;
  tags: string[];
  attachments: number[];
  files: FileRow[];
  status: string;
};
export function params(
  change: Record<string, string | number | undefined>,
  initial = "",
) {
  const p = new URLSearchParams(initial);
  for (const [key, val] of Object.entries(change))
    if (val) p.set(key, String(val));
    else p.delete(key);
  return p.toString();
}
export class Problem extends Error {
  fields: Record<string, string> = {};
}
export let token = "";
export function login(t: string) {
  if (!t) interrupted.clear();
  token = t;
}
const interrupted = new Map<string, string>();
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (token && path.startsWith("/admin"))
    headers.Authorization = "Bearer " + token;
  const key = method + path + JSON.stringify(body);
  if (method !== "GET")
    headers["Idempotency-Key"] = interrupted.get(key) || crypto.randomUUID();
  if (body && !(body instanceof FormData))
    headers["Content-Type"] = "application/json";
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(base + path, {
        method,
        headers,
        body: body instanceof FormData ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) {
        if (r.status >= 500 && !i && method === "GET") continue;
        const d = (await r.json()).detail;
        const e = new Problem(
          typeof d === "string" ? d : "Проверьте заполнение полей",
        );
        e.fields = d || {};
        throw e;
      }
      const result = await r.json();
      interrupted.delete(key);
      return result;
    } catch (e) {
      if (e instanceof Problem) throw e;
      if (method !== "GET" && !(body instanceof FormData))
        interrupted.set(key, headers["Idempotency-Key"]);
      if (i || method !== "GET")
        throw new Error("Сервер недоступен. Повторите запрос.");
    }
  }
}
