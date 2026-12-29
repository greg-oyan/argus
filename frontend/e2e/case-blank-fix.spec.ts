import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const FIRST = "ZTF18abujsbq";
const SECOND = "ZTF18abbdazk";

async function expectCaseView(page: Page, oid: string, pageErrors: string[]) {
  await expect
    .poll(async () => {
      if (pageErrors.length > 0) return `pageerror: ${pageErrors.join("\n")}`;
      if (await page.getByTestId("story-root").isVisible().catch(() => false)) return "rendered";
      return "blank";
    }, { timeout: 15_000 })
    .toBe("rendered");
  await expect(page).toHaveURL(new RegExp(`#case/${oid}$`));
  await expect(
    page.getByTestId("story-root").getByRole("heading", { name: "What is this?", exact: true }),
  ).toBeVisible();
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("opens two different case files after returning to the queue", async ({ page }) => {
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      await page.route("https://aladin.cds.unistra.fr/**", (route) =>
        route.fulfill({ contentType: "application/javascript", body: "window.A = { aladin: () => ({}) };" }),
      );
      await page.goto("/workstation/?nointro=1#queue");

      await page.getByRole("link", { name: "Inspect full case", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`#case/${FIRST}$`));
      await expectCaseView(page, FIRST, pageErrors);

      const evidenceDirectory = process.env.ARGUS_EVIDENCE_DIR;
      if (evidenceDirectory) {
        await mkdir(evidenceDirectory, { recursive: true });
        await page.screenshot({
          path: path.join(evidenceDirectory, `argus-case-${viewport.width}x${viewport.height}.png`),
          fullPage: false,
        });
      }

      if (viewport.width < 768) {
        await page.getByRole("button", { name: "Workstation menu" }).click();
      }
      const backToQueue = viewport.width < 768
        ? page.getByRole("group", { name: "Workstation menu actions" }).getByRole("button", { name: /Back to sky/ })
        : page.getByRole("button", { name: /Back to sky/ });
      await backToQueue.click();
      await expect(page).toHaveURL(/#queue$/);
      const stream = page.getByRole("region", { name: "Review stream" });
      await expect(stream.getByRole("heading", { name: FIRST, exact: true })).toBeVisible();
      await stream.getByRole("button", { name: "Next", exact: true }).click();
      await expect(stream.getByRole("heading", { name: SECOND, exact: true })).toBeVisible();
      await stream.getByRole("button", { name: "Open case file", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`#case/${SECOND}$`));
      await expectCaseView(page, SECOND, pageErrors);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
    });
  });
}
