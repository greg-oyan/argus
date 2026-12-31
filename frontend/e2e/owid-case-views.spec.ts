import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const OID = "ZTF18abujsbq";
const CASE = `/workstation/#case/${OID}`;
const REPORT = `/examples/${OID}/${OID}.casefile.html`;
const VERSION = "2026-06-09";

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) }))).toEqual([]);
}

async function download(page: Page, name: string, extension: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  expect(file.suggestedFilename()).toBe(`${OID}.lightcurve.${extension}`);
  return readFile(await file.path());
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
});

test("keeps pinned observations and leaves modified arrows to the browser", async ({ page }) => {
  await page.goto(CASE);
  await page.getByRole("button", { name: "Open expert view" }).click();
  const expertChart = page.getByTestId("light-curve-panel").last();
  await expertChart.locator('svg path[fill="#d46a6a"][transform]').first().click();
  const pinned = page.getByText("selected observation pinned", { exact: true });
  await expect(pinned).toBeVisible();

  const table = page.getByRole("tab", { name: "Table", exact: true });
  await table.click();
  await expect(pinned).toBeVisible();
  const uncanceled = await table.evaluate((tab) => [
    { altKey: true }, { ctrlKey: true }, { metaKey: true },
  ].every((modifier) => tab.dispatchEvent(new KeyboardEvent("keydown", {
    key: "ArrowLeft", bubbles: true, cancelable: true, ...modifier,
  }))));
  expect(uncanceled).toBe(true);
  await expect(page).toHaveURL(`${CASE}?view=table`);
  await table.press("ArrowLeft");
  await expect(page).toHaveURL(`${CASE}?view=chart`);
  await expect(pinned).toBeVisible();

  await page.getByRole("button", { name: "Back to sky" }).click();
  await page.getByRole("link", { name: "Inspect full case" }).click();
  await expect(page).toHaveURL(CASE);
  await page.getByRole("button", { name: "Open expert view" }).click();
  await expect(page.getByText("no point focus", { exact: true })).toBeVisible();
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("switches accessible case views and copies a link that restores the dated view", async ({ context, page }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.route(`**/${OID}.casefile.json`, async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        json.source_survey = "ZTF";
        json.source_provenance = { broker: "ALeRCE", survey: "ZTF" };
        json.classification_metadata = { source: "ALeRCE", class: "Test fixture label (not a classification)" };
        json.cross_survey_context.sources = [{ catalog: "SIMBAD", status: "test fixture", match_count: 0 }];
        json.light_curve_points[0].flags = "test fixture flag";
        await route.fulfill({ response, json });
      });
      await page.goto(`${CASE}?v=${VERSION}`);
      const tablist = page.getByRole("tablist", { name: "Case evidence views" });
      const chart = tablist.getByRole("tab", { name: "Chart", exact: true });
      const table = tablist.getByRole("tab", { name: "Table", exact: true });
      const sources = tablist.getByRole("tab", { name: "Sources", exact: true });
      await expect(chart).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("light-curve-panel")).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await expect(page).toHaveURL(`${CASE}?v=${VERSION}`);
      await expectNoAxeViolations(page);

      await chart.press("ArrowRight");
      await expect(table).toBeFocused();
      await expect(table).toHaveAttribute("aria-selected", "true");
      await expect(page).toHaveURL(`${CASE}?v=${VERSION}&view=table`);
      await expect(page.getByTestId("light-curve-panel")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Download PNG", exact: true })).toHaveCount(0);
      const observations = page.getByRole("region", { name: "Light-curve observations table" });
      await expect(observations).toHaveAttribute("tabindex", "0");
      await expect(observations.getByRole("columnheader")).toHaveText(["MJD", "Band", "Magnitude", "Uncertainty", "Flags"]);
      await expect(observations.getByRole("cell", { name: "test fixture flag" })).toBeVisible();
      if (viewport.width === 390) {
        expect(await observations.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      }
      await observations.press("ArrowRight");
      await expect(page).toHaveURL(`${CASE}?v=${VERSION}&view=table`);
      await expectNoAxeViolations(page);

      await sources.click();
      const panel = page.getByRole("tabpanel", { name: "Sources" });
      await expect(panel.getByText("Broker and catalog entries are external reported metadata, not Argus conclusions.")).toBeVisible();
      await expect(panel.getByText("ALeRCE", { exact: true }).first()).toBeVisible();
      await expect(panel.getByText("Test fixture label (not a classification)", { exact: true })).toBeVisible();
      await expect(panel.getByRole("heading", { name: "SIMBAD" })).toBeVisible();
      await expect(page).toHaveURL(`${CASE}?v=${VERSION}&view=sources`);
      await expectNoAxeViolations(page);
      await page.getByText("Share, download or cite", { exact: true }).click();
      await page.getByRole("button", { name: "Copy Permalink", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Permalink copied." })).toBeVisible();
      const permalink = await page.evaluate(() => navigator.clipboard.readText());
      expect(permalink).toBe(new URL(`${CASE}?v=${VERSION}&view=sources`, page.url()).href);
      await page.goto(permalink);
      await page.reload();
      await expect(sources).toHaveAttribute("aria-selected", "true");
      await expect(panel).toBeVisible();
      await sources.press("Home");
      await expect(chart).toBeFocused();
      await expect(page).toHaveURL(`${CASE}?v=${VERSION}&view=chart`);
    });

    test("downloads recorded CSV observations and a PNG of the chart", async ({ page }) => {
      await page.goto(`${CASE}?view=table`);
      const observations = page.getByRole("region", { name: "Light-curve observations table" });
      await expect(observations).toBeVisible();
      await page.getByText("Share, download or cite", { exact: true }).click();
      const csv = await download(page, "Download CSV", "csv");
      expect(csv.toString("utf8")).toContain("mjd,band,magnitude,uncertainty,flags\r\n58370.147916700225,r,19.370323,0.10798946,\r\n");
      const csvRows = csv.toString("utf8").trimEnd().split("\r\n");
      expect(csvRows.length).toBe(await observations.getByRole("row").count());

      await page.getByRole("tab", { name: "Chart", exact: true }).click();
      await expect(page.getByTestId("light-curve-panel").locator("canvas").first()).toBeVisible();
      const png = await download(page, "Download PNG", "png");
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(png.length).toBeGreaterThan(1024);
    });

    test("explains unavailable observations and export actions", async ({ page }) => {
      await page.route(`**/${OID}.casefile.json`, async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        json.light_curve_points = [];
        json.model_comparisons = [];
        await route.fulfill({ response, json });
      });
      await page.goto(`${CASE}?view=table`);
      await expect(page.getByText("No light-curve observations are recorded in this case file.")).toBeVisible();
      await page.getByText("Share, download or cite", { exact: true }).click();
      await page.getByRole("button", { name: "Download CSV", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "No light-curve observations are available to download." })).toBeVisible();
      await page.getByRole("tab", { name: "Chart", exact: true }).click();
      await expect(page.getByText(/No point-level light-curve data is available/)).toBeVisible();
      await page.getByRole("button", { name: "Download PNG", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Chart PNG is unavailable." })).toBeVisible();
    });

    test("keeps the static case report accessible without page-level horizontal scrolling", async ({ page }) => {
      await page.goto(REPORT);
      const perFilter = page.getByRole("region", { name: "Per-filter summary table" });
      await expect(perFilter).toHaveAttribute("tabindex", "0");
      if (viewport.width === 390) {
        expect(await perFilter.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      await expectNoAxeViolations(page);
    });
  });
}
