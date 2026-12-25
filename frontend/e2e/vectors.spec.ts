import { expect, test } from "@playwright/test";

test("Стрелки над векторами в условии и решении", async ({ page }) => {
  await page.route("**/api/v1/tasks/209", (route) =>
    route.fulfill({
      json: {
        id: 209,
        body: "Найдите длину $8\\vec a + 4\\vec b$.",
        solution: "Вычислим $\\vec a$ и $\\vec b$.",
        answer: "20",
        tags: [],
        files: [],
        attachments: [],
        difficulty: 1,
      },
    }),
  );
  await page.goto("/tasks/209");
  await page.getByText("Решение", { exact: true }).click();
  const vectors = page.locator("article .katex-html .accent");
  await expect(vectors).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  for (const vector of await vectors.all()) {
    const arrow = await vector.locator("svg").boundingBox();
    const letter = await vector.locator(".mathnormal").boundingBox();
    expect(arrow!.y).toBeLessThan(letter!.y + letter!.height / 2);
    const center = arrow!.x + arrow!.width / 2;
    expect(center).toBeGreaterThan(letter!.x);
    expect(center).toBeLessThan(letter!.x + letter!.width);
  }
});
