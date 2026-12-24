import katex from "katex";
import fs from "node:fs";
const records = JSON.parse(fs.readFileSync(0, "utf8"));
for (const [i, t] of records.entries())
  for (const k of ["body", "solution", "answer"]) {
    const text = t[k]
      .replace(
        /~~~[\s\S]*?~~~|\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60]*\x60/g,
        "",
      )
      .replace(/\\\$/g, "");
    const rest = text.replace(/(\$\$?)([^$]+?)\1/g, (_, sep, tex) => {
      try {
        katex.renderToString(tex, {
          throwOnError: true,
          trust: false,
          displayMode: sep.length === 2,
        });
      } catch {
        throw Error("Проверьте формулу: " + (i + 1) + " / " + k);
      }
      return "";
    });
    if (rest.includes("$"))
      throw Error("Незакрытая формула: " + (i + 1) + " / " + k);
  }
