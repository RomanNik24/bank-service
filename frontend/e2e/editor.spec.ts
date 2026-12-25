import { test, expect } from "@playwright/test";

test("Автосохранение, возврат версии, копирование и корзина", async ({
  page,
}) => {
  test.setTimeout(40000);
  page.on("dialog", (d) => d.accept());
  await page.goto("/admin?prototype=1");
  await page.getByLabel("Локальный ключ").fill("fixture");
  await page.getByText("Войти").click();
  const field = page.locator("#body");
  await field.fill("Первая редакция");
  await expect(page.getByText("Черновик сохранён автоматически")).toBeVisible({
    timeout: 8000,
  });
  await field.fill("Вторая редакция");
  await page.getByText("Сохранить", { exact: true }).click();
  await page.getByText("История изменений").click();
  await page.getByRole("button", { name: /Версия 1 · Черновик/ }).click();
  await page.getByText("Вернуть эту версию в черновики").click();
  await expect(field).toHaveValue("Первая редакция");
  await page.getByText("Дублировать").click();
  await expect(page.getByText("Создана копия в черновиках")).toBeVisible();
  await page.getByText("В корзину", { exact: true }).click();
  await expect(
    page.getByText("Задача в корзине", { exact: true }),
  ).toBeVisible();
  await expect(field).toBeDisabled();
  await page.getByText("Список задач").click();
  await page.getByLabel("Статус", { exact: true }).selectOption("trash");
  await expect(
    page.locator("button.branch").filter({ hasText: "Первая редакция" }),
  ).toHaveCount(1);
  await page.getByText("Восстановить в черновики", { exact: true }).click();
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue("Первая редакция");
});
test("Поиск по ID с главной", async ({ page }) => {
  await page.goto("/");
  const search = page.getByLabel("Поиск", { exact: true });
  await search.fill("№2");
  await search.press("Enter");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.getByText("Задача №2")).toBeVisible();
});
