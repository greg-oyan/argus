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

async function expectCompactHeader(header: Locator) {
  const headerBounds = await header.boundingBox();
  expect(headerBounds?.height).toBeLessThan(72);

  const controlBounds = await Promise.all([
    header.locator(".argus-header-wordmark").boundingBox(),
    header.getByRole("button", { name: "Search", exact: true }).boundingBox(),
    header.getByRole("button", { name: "Workstation menu" }).boundingBox(),
  ]);
  expect(controlBounds.every((bounds) => bounds !== null)).toBe(true);
  const topPositions = controlBounds.map((bounds) => bounds?.y ?? Number.NaN);
  expect(Math.max(...topPositions) - Math.min(...topPositions)).toBeLessThanOrEqual(4);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
});

test.describe("touch toolbar", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("keeps the phone header compact and exposes route actions in the menu", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    for (const route of [QUEUE, CASE]) {
      await page.goto(route);
      if (route === CASE) await expect(page.getByTestId("story-root")).toBeVisible();
      const header = page.getByRole("banner");
      const tools = header.getByRole("group", { name: "Workstation tools" });
      const search = tools.getByRole("button", { name: "Search", exact: true });
      const menuButton = tools.getByRole("button", { name: "Workstation menu" });

      await expect(search).toBeVisible();
      await expect(menuButton).toBeVisible();
      await expectCompactHeader(header);
      await expect(header.locator("kbd:visible")).toHaveCount(0);
      await expect(page.getByText("Ctrl+K", { exact: true }).filter({ visible: true })).toHaveCount(0);
      await expect(page.getByText("Esc", { exact: true })).toBeHidden();
      await expect(header.getByRole("button", { name: "?", exact: true })).toHaveCount(0);

      if (route === QUEUE) {
        await expect(header.getByRole("button", { name: "Start tour", exact: true })).toHaveCount(0);
        await expect(header.getByRole("button", { name: "Classroom Mode", exact: true })).toHaveCount(0);
        await expect(header.getByRole("button", { name: /^Export followed objects/ })).toHaveCount(0);
      } else {
        await expect(header.getByRole("button", { name: /Back to sky/ })).toHaveCount(0);
        await expect(header.getByRole("button", { name: "Classroom Mode", exact: true })).toHaveCount(0);
        await expect(header.getByRole("button", { name: "Previous flagged object" })).toHaveCount(0);
        await expect(header.getByRole("button", { name: "Next flagged object" })).toHaveCount(0);
      }

      await menuButton.click();
      const actions = header.getByRole("group", { name: "Workstation menu actions" });
      await expectMenuWithinViewport(actions, 390);
      await expect(actions.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
      await expect(actions.getByRole("button", { name: "Keyboard shortcuts" })).toBeVisible();
      await expect(actions.getByRole("button", { name: "Light theme" })).toBeVisible();

      if (route === QUEUE) {
        await expect(actions.getByRole("button", { name: "Start tour", exact: true })).toBeVisible();
        const classroom = actions.getByRole("button", { name: "Classroom Mode", exact: true });
        await expect(classroom).toHaveAttribute("aria-pressed", "false");
        await expect(actions.getByRole("button", { name: /^Export followed objects \(\d+\)$/ })).toBeVisible();
        await classroom.click();
        await expect(classroom).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId("queue-lead-summary")).toContainText("write your own explanation");
        await classroom.click();
        await expect(classroom).toHaveAttribute("aria-pressed", "false");
      } else {
        await expect(actions.getByRole("button", { name: /Back to sky/ })).toBeVisible();
        await expect(actions.getByRole("button", { name: "Classroom Mode", exact: true })).toBeVisible();
        await expect(actions.getByRole("button", { name: "Previous flagged object" })).toBeVisible();
        await expect(actions.getByRole("button", { name: "Next flagged object" })).toBeVisible();
      }
      await menuButton.click();
    }

    const header = page.getByRole("banner");
    const tools = header.getByRole("group", { name: "Workstation tools" });
    const menuButton = tools.getByRole("button", { name: "Workstation menu" });
    await menuButton.click();
    const actions = header.getByRole("group", { name: "Workstation menu actions" });
    await expect(actions.getByRole("button", { name: "Search", exact: true })).toHaveCount(0);
    await expect(actions.getByRole("button", { name: "Keyboard shortcuts" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Light theme" })).toBeVisible();
    await expect(header.locator("kbd:visible")).toHaveCount(0);

    await actions.getByRole("button", { name: "Keyboard shortcuts" }).click();
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(shortcuts).toBeVisible();
    await shortcuts.getByRole("button", { name: "Close" }).click();
    await expect(actions).toBeVisible();
    await expect(header.locator("kbd:visible")).toHaveCount(0);

    const search = tools.getByRole("button", { name: "Search", exact: true });
    await search.click();
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
    await expect(search).toBeFocused();
    expect(pageErrors).toEqual([]);
  });
});

test.describe("landscape touch toolbar", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  for (const { name, route } of [
    { name: "queue", route: QUEUE },
    { name: "case", route: CASE },
  ]) {
    test(`keeps the last menu item reachable on the ${name}`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto(route);
      if (route === CASE) await expect(page.getByTestId("story-root")).toBeVisible();

      const header = page.getByRole("banner");
      await header.getByRole("button", { name: "Workstation menu" }).click();
      const actions = header.getByRole("group", { name: "Workstation menu actions" });
      await expectMenuWithinViewport(actions, 844);

      const panelBounds = await actions.boundingBox();
      expect(panelBounds).not.toBeNull();
      if (!panelBounds) return;
      expect(panelBounds.y).toBeGreaterThanOrEqual(0);
      expect(panelBounds.y + panelBounds.height).toBeLessThanOrEqual(390);
      const panelStyle = await actions.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return { maxHeight: Number.parseFloat(style.maxHeight), overflowY: style.overflowY };
      });
      expect(panelStyle.maxHeight).toBeLessThanOrEqual(310);
      expect(panelStyle.overflowY).toBe("auto");

      const lightTheme = actions.getByRole("button", { name: "Light theme" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await lightTheme.scrollIntoViewIfNeeded();
      const visibleLightThemeBounds = await lightTheme.boundingBox();
      expect(visibleLightThemeBounds).not.toBeNull();
      if (!visibleLightThemeBounds) return;
      expect(visibleLightThemeBounds.y).toBeGreaterThanOrEqual(panelBounds.y);
      expect(visibleLightThemeBounds.y + visibleLightThemeBounds.height)
        .toBeLessThanOrEqual(panelBounds.y + panelBounds.height);
      await lightTheme.click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expect(lightTheme).toHaveAttribute("aria-pressed", "true");
      expect(pageErrors).toEqual([]);
    });
  }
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

      if (route === QUEUE) {
        await expect(header.getByRole("button", { name: "Start tour", exact: true })).toBeVisible();
        await expect(header.getByRole("button", { name: "Classroom Mode", exact: true })).toBeVisible();
        await expect(header.getByRole("button", { name: /^Export followed objects \(\d+\)$/ })).toBeVisible();
      } else {
        await expect(header.getByRole("button", { name: /Back to sky/ })).toBeVisible();
        await expect(header.getByRole("button", { name: "Classroom Mode", exact: true })).toBeVisible();
        await expect(header.getByRole("button", { name: "Previous flagged object" })).toBeVisible();
        await expect(header.getByRole("button", { name: "Next flagged object" })).toBeVisible();
      }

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
    await expect(actions.getByRole("button", { name: "Start tour", exact: true })).toHaveCount(0);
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
