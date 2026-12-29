import { expect, test, type Locator } from "@playwright/test";

const QUEUE = "/workstation/?nointro=1#queue";
const CASE = "/workstation/?nointro=1#case/ZTF18abujsbq";

async function expectMenuWithinViewport(actions: Locator, width: number) {
  await expect(actions).toBeVisible();
  const bounds = await actions.boundingBox();
  expect(bounds).not.toBeNull();
  if (!bounds) return;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
});

test.describe("touch toolbar", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("hides header keyboard hints and groups tools in one menu", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    for (const route of [QUEUE, CASE]) {
      await page.goto(route);
      const header = page.getByRole("banner");
      const tools = header.getByRole("group", { name: "Workstation tools" });

      await expect(tools.getByRole("button", { name: "Workstation menu" })).toHaveCount(1);
      await expect(tools.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
      await expect(header.locator("kbd:visible")).toHaveCount(0);
      await expect(page.getByText("Ctrl+K", { exact: true }).filter({ visible: true })).toHaveCount(0);
      await expect(page.getByText("Esc", { exact: true })).toBeHidden();
      await expect(header.getByRole("button", { name: "?", exact: true })).toHaveCount(0);

      const menuButton = tools.getByRole("button", { name: "Workstation menu" });
      await menuButton.click();
      const actions = header.getByRole("group", { name: "Workstation menu actions" });
      await expectMenuWithinViewport(actions, 390);
      await menuButton.click();
    }

    const header = page.getByRole("banner");
    const tools = header.getByRole("group", { name: "Workstation tools" });
    const menuButton = tools.getByRole("button", { name: "Workstation menu" });
    await menuButton.click();
    const actions = header.getByRole("group", { name: "Workstation menu actions" });
    await expect(actions.getByRole("button", { name: "Search", exact: true })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Keyboard shortcuts" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Light theme" })).toBeVisible();
    await expect(header.locator("kbd:visible")).toHaveCount(0);

    await actions.getByRole("button", { name: "Keyboard shortcuts" }).click();
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(shortcuts).toBeVisible();
    await shortcuts.getByRole("button", { name: "Close" }).click();
    await expect(actions).toBeVisible();
    await expect(header.locator("kbd:visible")).toHaveCount(0);

    const search = actions.getByRole("button", { name: "Search", exact: true });
    await search.click();
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
    await expect(search).toBeFocused();
    expect(pageErrors).toEqual([]);
  });
});

test.describe("desktop toolbar", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false });

  test("keeps one quiet Search control and preserves keyboard shortcuts", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    for (const route of [QUEUE, CASE]) {
      await page.goto(route);
      const header = page.getByRole("banner");
      const search = header.getByRole("button", { name: "Search", exact: true });

      await expect(search).toHaveCount(1);
      await expect(search).toHaveAttribute("title", "Search (Ctrl/Cmd+K)");
      await expect(header.locator("kbd:visible")).toHaveCount(0);
      await expect(header.getByRole("button", { name: "?", exact: true })).toHaveCount(0);

      const menuButton = header.getByRole("button", { name: "Workstation menu" });
      await menuButton.click();
      const actions = header.getByRole("group", { name: "Workstation menu actions" });
      await expectMenuWithinViewport(actions, 1440);
      await menuButton.click();
    }

    await page.goto(QUEUE);
    const header = page.getByRole("banner");
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);

    await page.keyboard.press("?");
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(shortcuts).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shortcuts).toHaveCount(0);

    await header.getByRole("button", { name: "Workstation menu" }).click();
    const actions = header.getByRole("group", { name: "Workstation menu actions" });
    await expect(actions.getByRole("button", { name: "Keyboard shortcuts" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Light theme" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test("closes on an outside pointerdown without focusing a removed menu action", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto(QUEUE);
    const header = page.getByRole("banner");
    const menuButton = header.getByRole("button", { name: "Workstation menu" });
    await menuButton.click();
    const actions = header.getByRole("group", { name: "Workstation menu actions" });
    const shortcuts = actions.getByRole("button", { name: "Keyboard shortcuts" });
    await shortcuts.focus();
    await expect(shortcuts).toBeFocused();

    await page.locator("body").click({ position: { x: 1, y: 1 } });
    await expect(actions).toHaveCount(0);
    const focusIsMounted = await page.evaluate(() => {
      const activeElement = document.activeElement;
      return activeElement instanceof HTMLElement && activeElement.isConnected
        && !activeElement.closest('[aria-label="Workstation menu actions"]');
    });
    expect(focusIsMounted).toBe(true);
    expect(pageErrors).toEqual([]);
  });
});
