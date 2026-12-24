import { expect, test } from "vitest";
import { params } from "../src/api";
test("Сброс ветки и кодирование поиска", () =>
  expect(params({ topic: undefined, q: "А & Б" }, "topic=2&page=3")).toBe(
    "page=3&q=%D0%90+%26+%D0%91",
  ));
