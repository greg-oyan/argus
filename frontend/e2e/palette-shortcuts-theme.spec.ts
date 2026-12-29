import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const QUEUE = "/workstation/#queue";
const CASE = "/workstation/#case/ZTF18abujsbq";
const INDEX = "**/examples/index.json";
const DETAIL = "**/ZTF18abujsbq.casefile.json";

async function expectNoBlockingAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("uses the palette and shortcuts entirely from the keyboard without leaving the case on Escape", async ({ page }) => {
      await page.goto(QUEUE);
      const header = page.getByRole("banner");
      await expect(header.getByRole("button", { name: "Workstation menu" })).toBeVisible();
      if (viewport.width >= 768) {
        await expect(header.getByRole("button", { name: "Search", exact: true })).toBeVisible();
      }
      await page.keyboard.press("Control+k");
      const dialog = page.getByRole("dialog", { name: "Command palette" });
      const search = dialog.getByRole("combobox");
      await expect(search).toBeFocused();
      await expect(dialog.getByRole("option", { name: "Open Shortcuts ?" })).toBeVisible();
      await page.keyboard.type("no matching object 0000");
      await expect(dialog.getByRole("status")).toHaveText("No matching objects or commands. Try a different search.");
      await page.keyboard.press("?");
      await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveCount(0);
      await page.keyboard.press("Control+a");
      await page.keyboard.type("z18abjsbq");
      await expect(dialog.getByRole("option", { name: /^ZTF18abujsbq/ })).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(CASE);
      await expect(page.getByTestId("light-curve-panel")).toBeVisible();
      await expect(dialog).toHaveCount(0);

      await page.keyboard.press("Meta+k");
      await expect(search).toBeFocused();
      await page.keyboard.type("switch table");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("tab", { name: "Table" })).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Control+k");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(`${CASE}?view=table`);

      await page.keyboard.press("?");
      const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      await expect(sheet.getByRole("heading", { name: "Queue Review Stream" })).toBeVisible();
      await expect(sheet.getByRole("heading", { name: "Case View" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(page).toHaveURL(`${CASE}?view=table`);
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(QUEUE);
    });

    test("opens both dialogs from header controls and restores focus on dismissal", async ({ page }) => {
      await page.goto(CASE);
      await expect(page.getByTestId("light-curve-panel")).toBeVisible();
      const header = page.getByRole("banner");
      const menu = header.getByRole("button", { name: "Workstation menu" });
      if (viewport.width < 768) await menu.click();
      const searchButton = header.getByRole("button", { name: "Search", exact: true });
      await searchButton.click();
      const search = page.getByRole("combobox", { name: "Search objects and commands" });
      await expect(search).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(searchButton).toBeFocused();
      if (viewport.width >= 768) await menu.click();
      const shortcuts = header.getByRole("button", { name: "Keyboard shortcuts" });
      await shortcuts.click();
      const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      await expect(sheet).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(shortcuts).toBeFocused();
      await expect(page).toHaveURL(CASE);
      await searchButton.click();
      await search.fill("open shortcuts");
      await search.press("Enter");
      await expect(sheet).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(CASE);
    });

    test("dismisses the command palette only on a genuine backdrop click", async ({ page }) => {
      await page.goto(QUEUE);
      const header = page.getByRole("banner");
      if (viewport.width < 768) await header.getByRole("button", { name: "Workstation menu" }).click();
      const searchButton = header.getByRole("button", { name: "Search", exact: true });
      await searchButton.click();
      const dialog = page.getByRole("dialog", { name: "Command palette" });
      const bounds = (await dialog.boundingBox())!;

      await page.mouse.click(bounds.x + 5, bounds.y + 5);
      await expect(dialog).toBeVisible();
      await dialog.dispatchEvent("click", { clientX: 0, clientY: 0, detail: 1 });
      await expect(dialog).toBeVisible();
      await dialog.dispatchEvent("click", { clientX: 2, clientY: 2, detail: 0 });
      await expect(dialog).toBeVisible();

      await page.mouse.click(2, 2);
      await expect(dialog).toHaveCount(0);
      await expect(searchButton).toBeFocused();
    });

    test("restores focus when retrying a failed case request", async ({ page }) => {
      await page.route(DETAIL, (route) => route.fulfill({ status: 503 }), { times: 2 });
      const url = `${CASE}?view=table`;
      await page.goto(url);
      const alert = page.getByRole("alert");
      const retry = page.getByRole("button", { name: "Retry", exact: true });
      await expect(alert).toContainText("The case-file JSON could not be loaded.");

      await retry.press("Enter");
      await expect(alert).toContainText("The case-file JSON could not be loaded.");
      await expect(retry).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(page.getByRole("region", { name: "Light-curve observations table" })).toBeVisible();
      await expect(page.getByRole("main")).toBeFocused();
      await expect(page).toHaveURL(url);
    });

    test("uses the system theme until toggled and persists the choice with no blocking axe violations", async ({ page }) => {
      await page.goto(QUEUE);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const html = page.locator("html");
      const menu = page.getByRole("button", { name: "Workstation menu" });
      await menu.click();
      const theme = page.getByRole("button", { name: "Light theme" });
      await expect(html).toHaveAttribute("data-theme", "dark");
      await expectNoBlockingAxe(page);
      await page.emulateMedia({ colorScheme: "light" });
      await expect(html).toHaveAttribute("data-theme", "light");
      await expectNoBlockingAxe(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await expect(theme).toHaveAttribute("aria-pressed", "false");
      await theme.press("Enter");
      await expect(theme).toHaveAttribute("aria-pressed", "true");
      await page.reload();
      await expect(html).toHaveAttribute("data-theme", "light");
      await page.goto(CASE);
      await expect(page.getByTestId("light-curve-panel")).toBeVisible();
      await expect(html).toHaveAttribute("data-theme", "light");
      await expectNoBlockingAxe(page);
      await menu.click();
      await theme.press("Enter");
      await expect(html).toHaveAttribute("data-theme", "dark");
      await expectNoBlockingAxe(page);
      await page.reload();
      await expect(html).toHaveAttribute("data-theme", "dark");
    });

    test("retries failed queue and case requests in place and provides an action on empty routes", async ({ page }) => {
      await page.route(INDEX, (route) => route.fulfill({ status: 503 }), { times: 1 });
      await page.goto(QUEUE);
      await expect(page.getByRole("alert")).toContainText("Unable to load case-file index");
      await page.getByRole("button", { name: "Retry", exact: true }).click();
      await expect(page.getByText("Review queue reloaded.", { exact: true })).toBeAttached();
      await expect(page).toHaveURL(QUEUE);

      await page.route(DETAIL, (route) => route.fulfill({ status: 503 }), { times: 1 });
      await page.goto(`${CASE}?v=2026-06-09&view=table`);
      await page.reload();
      await expect(page.getByRole("alert")).toContainText("The case-file JSON could not be loaded.");
      await page.getByRole("button", { name: "Retry", exact: true }).click();
      await expect(page.getByRole("region", { name: "Light-curve observations table" })).toBeVisible();
      await expect(page.getByText("Case ZTF18abujsbq reloaded.", { exact: true })).toBeAttached();
      await expect(page).toHaveURL(`${CASE}?v=2026-06-09&view=table`);

      await page.goto("/workstation/#case/missing-object");
      await page.getByRole("button", { name: "Browse review queue" }).click();
      await expect(page).toHaveURL(QUEUE);
      await page.route(INDEX, (route) => route.fulfill({ json: { entries: [] } }), { times: 1 });
      await page.reload();
      await expect(page.getByRole("status")).toHaveText("No case files are queued for review.");
      await page.getByRole("button", { name: "Refresh queue" }).click();
      await expect(page.getByText("Review queue reloaded.", { exact: true })).toBeAttached();
    });
  });
}
