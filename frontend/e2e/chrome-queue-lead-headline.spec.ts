import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("uses cautious wording for the historical sample data", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/workstation/?nointro=1#queue");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("A strange object worth a second look");
      await expect(page.getByText(/Historical sample, not a report from last night\./)).toBeVisible();
    });
  });
}
