import { test, expect } from "@playwright/test";
test("Каталог и постоянная ссылка", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Математика · Профиль").click();
  await page.getByText("Геометрия", { exact: true }).click();
  await page.getByRole("link", { name: "Банк ФИПИ →", exact: true }).click();
  await expect(page.getByText(/Пока нет задач/)).toBeVisible();
  await page.getByText(/Темы и источники/).click();
  await expect(page.locator('a[href*="shkolkovo"]')).toHaveCount(0);
  await page.locator(".topic-links a").first().click();
  await expect(page.locator("article")).toHaveCount(20);
  await page.getByText(/Темы и источники/).click();
  await page.getByText("Все задачи №1", { exact: false }).first().click();
  await page.reload();
  await expect(page.locator("article")).toHaveCount(20);
  await page
    .locator("article")
    .first()
    .getByText("Ответ", { exact: true })
    .click();
  await page
    .locator("article")
    .nth(1)
    .getByText("Решение", { exact: true })
    .click();
  await expect(page.locator("details[open]")).toHaveCount(2);
  await page.getByText("Далее →").click();
  await page.getByText("Задача №22").click();
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator("details[open]")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText("Задача №22")).toBeVisible();
  await page.getByText(/Темы и источники/).click();
  await page.getByText(/Темы без задач/).click();
  await page.getByText("Пустая тема").click();
  await expect(page.getByText(/Пока нет задач/)).toBeVisible();
  await page.getByText("Предметы", { exact: true }).click();
  await page.getByText("Математика · База").click();
  await expect(page).toHaveURL(/direction=base$/);
});
test("Ширина и клавиатура", async ({ page }) => {
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/catalog?direction=profile&number=1&all=1");
    await expect(page.locator(".katex").first()).toBeVisible();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
      "A",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
test("Редактор", async ({ page }) => {
  await page.goto("/admin?prototype=1");
  await page.getByLabel("Локальный ключ").fill("fixture");
  await page.getByText("Войти").click();
  await page.locator("#body").fill("Тест редактора");
  await page.getByText("Сохранить", { exact: true }).click();
  await expect(page.getByText("Сохранено", { exact: true })).toBeVisible();
  await page.getByText("Опубликовать").click();
  await expect(page.getByText("Введите год")).toBeVisible();
  await expect(page.locator("#body")).toHaveValue("Тест редактора");
});
test("Пакет агентов создаёт единственный черновик", async ({ request }) => {
  const { execFileSync } = await import("node:child_process");
  const run = (apply: boolean) =>
    execFileSync(
      "uv",
      [
        "run",
        "--project",
        "../backend",
        "python",
        "../scripts/import.py",
        "../data/example.json",
        ...(apply ? ["--apply"] : []),
      ],
      {
        env: {
          ...process.env,
          BANK_API: "http://127.0.0.1:58100",
          BANK_TOKEN: "fixture",
          PYTHONIOENCODING: "utf-8",
        },
      },
    );
  const drafts = async () =>
    (
      await (
        await request.get("/api/v1/admin/tasks?status=draft", {
          headers: { Authorization: "Bearer fixture" },
        })
      ).json()
    ).length;
  const n = await drafts();
  run(false);
  expect(await drafts()).toBe(n);
  run(true);
  run(true);
  expect(await drafts()).toBe(n + 1);
});
test("Обрыв сети и повтор", async ({ page }) => {
  await page.route("**/api/v1/tasks?*", (route) => route.abort());
  await page.goto("/catalog?direction=profile&number=1&all=1");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.unroute("**/api/v1/tasks?*");
  await page.getByText("Повторить").click();
  await expect(page.locator("article")).toHaveCount(20);
});
test("Ссылка открывается отдельно", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/catalog?direction=profile&number=1&all=1");
  await page.locator("article").nth(1).getByText("Скопировать ссылку").click();
  await expect(page.getByText("Скопировано")).toBeVisible();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  const second = await context.newPage();
  await second.goto(url);
  await expect(second.locator("article")).toHaveCount(1);
  await expect(second.locator("details[open]")).toHaveCount(0);
});
