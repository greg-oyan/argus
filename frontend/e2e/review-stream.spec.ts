import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const QUEUE = "/workstation/#queue";
const FIRST = "ZTF18abujsbq";
const SECOND = "ZTF18abbdazk";
const THIRD = "ZTF18aaxddtg";
const FOURTH = "ZTF17aabblzo";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
});

test("keeps decisions made in other tabs when saving, undoing or restoring history", async ({ context, page }) => {
  const other = await context.newPage();
  await other.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
  await Promise.all([page.goto(QUEUE), other.goto(QUEUE)]);
  const stream = page.getByRole("region", { name: "Review stream" });
  const otherStream = other.getByRole("region", { name: "Review stream" });
  const history = stream.getByRole("list", { name: "Decision history" });
  const rows = history.getByRole("listitem");
  const decide = (name: string) => stream.getByRole("button", { name, exact: true }).click();
  const decideElsewhere = (name: string) => otherStream.getByRole("button", { name, exact: true }).click();

  await expect(stream.getByText("No decisions recorded yet.")).toBeVisible();
  await decideElsewhere("Follow up");
  await decide("Needs check");
  await expect(rows).toHaveCount(2);
  await decideElsewhere("Routine");
  await decide("Undo");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Routine");
  await expect(rows.nth(1)).toContainText("Follow up");

  await decideElsewhere("Skip");
  await decide("Clear history");
  await expect(stream.getByText("No decisions recorded yet.")).toBeVisible();
  await decideElsewhere("Needs check");
  await decide("Undo");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Needs check");
  await expect(rows.nth(1)).toContainText("Skipped");
  await expect(rows.nth(2)).toContainText("Routine");
  await expect(rows.nth(3)).toContainText("Follow up");
});

test("resumes the reviewed object when leaving case tour step three", async ({ page }) => {
  await page.goto(QUEUE);
  const stream = page.getByRole("region", { name: "Review stream" });
  await expect(stream).toBeVisible();
  await page.getByRole("button", { name: "Start tour" }).click();
  const intro = page.getByRole("dialog", { name: "Step 1 of 3" });
  await expect(stream).toBeHidden();
  for (let beat = 0; beat < 3; beat++) {
    await intro.getByRole("button", { name: "Next" }).click();
  }
  const stepTwo = page.getByRole("dialog", { name: "Step 2 of 3" });
  await expect(stream).toBeHidden();
  await stepTwo.getByRole("button", { name: "Next" }).click();
  await stream.getByRole("button", { name: "Next", exact: true }).click();
  await stream.getByRole("button", { name: "Open case file" }).click();
  await expect(page).toHaveURL(`/workstation/#case/${SECOND}`);
  await expect(page.getByRole("dialog", { name: "Step 3 of 3" })).toBeVisible();
  await page.getByRole("button", { name: "Back to sky" }).click();
  await expect(stream.getByRole("heading", { name: SECOND })).toBeVisible();
  await page.keyboard.press("j");
  await expect(stream.getByRole("heading", { name: THIRD })).toBeVisible();
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("reviews cases without sky imagery using the keyboard, and can undo or open a case", async ({ page }) => {
      await page.goto(QUEUE);
      const stream = page.getByRole("region", { name: "Review stream" });
      const activeCase = stream.getByRole("heading", { level: 3 }).first();
      await expect(activeCase).toHaveText(FIRST);

      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      await expect(page).toHaveURL(QUEUE);
      await expect(stream.getByText("1 / 6", { exact: true })).toBeVisible();
      for (const [name, key] of [["Prev", "K"], ["Next", "J"], ["Follow up", "1"], ["Needs check", "2"], ["Routine", "3"], ["Skip", "S"]]) {
        const action = stream.getByRole("button", { name, exact: true });
        await expect(action.getByText(key, { exact: true })).toBeVisible();
        const box = await action.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }

      await page.keyboard.press("j");
      await expect(activeCase).toHaveText(SECOND);
      await page.keyboard.press("k");
      await expect(activeCase).toHaveText(FIRST);
      await page.keyboard.press("1");
      await expect(stream.getByText(`Saved: Follow up for ${FIRST}. Next: ${SECOND}.`)).toBeVisible();
      await expect(activeCase).toHaveText(SECOND);
      await page.keyboard.press("2");
      await expect(activeCase).toHaveText(THIRD);
      await page.keyboard.press("3");
      await expect(activeCase).toHaveText(FOURTH);
      await page.keyboard.press("s");
      await expect(stream.getByText("5 / 6", { exact: true })).toBeVisible();
      await expect(stream.getByText(/3 reviewed/)).toBeVisible();

      const history = stream.getByRole("list", { name: "Decision history" });
      const rows = history.getByRole("listitem");
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(0)).toContainText("Skipped");
      await expect(rows.nth(1)).toContainText("Routine");
      await expect(rows.nth(2)).toContainText("Needs check");
      await expect(rows.nth(3)).toContainText("Follow up");
      await expect(rows.nth(0).locator("time")).toHaveAttribute("datetime", /^\d{4}-\d\d-\d\dT/);
      await stream.getByRole("button", { name: "Undo", exact: true }).press("Enter");
      await expect(activeCase).toHaveText(FOURTH);
      await expect(rows).toHaveCount(3);
      await history.getByRole("button", { name: `Jump to ${FIRST}` }).press("Enter");
      await expect(activeCase).toHaveText(FIRST);
      await stream.getByRole("button", { name: "Open case file" }).press("Enter");
      await expect(page).toHaveURL(`/workstation/#case/${FIRST}`);
      await expect(page.getByTestId("story-root")).toBeVisible();
    });

    test("persists filters and decisions, resets empty results, and can clear and restore history", async ({ page }) => {
      await page.goto(QUEUE);
      const stream = page.getByRole("region", { name: "Review stream" });
      const search = stream.getByRole("searchbox", { name: "Search object ID" });
      const status = stream.getByRole("combobox", { name: "Review status" });
      await stream.getByRole("button", { name: "Next", exact: true }).click();
      await expect(stream.getByText("2 / 6", { exact: true })).toBeVisible();
      await stream.getByRole("button", { name: "Prev", exact: true }).click();
      await expect(stream.getByText("1 / 6", { exact: true })).toBeVisible();
      await stream.getByRole("button", { name: "Follow up", exact: true }).click();
      await status.selectOption("follow-up");
      await search.fill(FIRST.toLowerCase());
      await page.reload();
      await expect(status).toHaveValue("follow-up");
      await expect(search).toHaveValue(FIRST.toLowerCase());
      await expect(stream.getByText("1 / 1", { exact: true })).toBeVisible();
      await expect(stream.getByText(/1 reviewed/)).toBeVisible();

      await search.press("End");
      await search.press("j");
      await search.press("k");
      await search.press("1");
      await search.press("s");
      await expect(search).toHaveValue(`${FIRST.toLowerCase()}jk1s`);
      const history = stream.getByRole("list", { name: "Decision history" });
      await expect(history.getByRole("listitem")).toHaveCount(1);
      await expect(stream.getByText("No case files match the current filters.")).toBeVisible();
      await stream.getByRole("button", { name: "Reset filters" }).click();
      await expect(status).toHaveValue("all");
      await expect(search).toHaveValue("");
      await expect(stream.getByText("1 / 6", { exact: true })).toBeVisible();

      await stream.getByRole("button", { name: "Clear history" }).click();
      await expect(stream.getByText("No decisions recorded yet.")).toBeVisible();
      await expect(stream.getByText(/0 reviewed/)).toBeVisible();
      await stream.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(history.getByRole("listitem")).toHaveCount(1);
      await expect(stream.getByText(/1 reviewed/)).toBeVisible();

      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter(({ id, impact }) => id === "region" || impact === "serious" || impact === "critical")).toEqual([]);
    });

    test("reports storage failures without advancing or changing a decision", async ({ page }) => {
      await page.addInitScript(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === "argus.reviewHistory.v1" || key === "argus.reviewFilters.v1") {
            throw new DOMException("Storage unavailable", "QuotaExceededError");
          }
          setItem.call(this, key, value);
        };
      });
      await page.goto(QUEUE);
      const stream = page.getByRole("region", { name: "Review stream" });
      await stream.getByRole("button", { name: "Needs check", exact: true }).click();
      await expect(stream.getByText("Review history could not be saved in this browser. No decision was changed.")).toBeVisible();
      await expect(stream.getByText("1 / 6", { exact: true })).toBeVisible();
      await expect(stream.getByText(/0 reviewed/)).toBeVisible();
      await expect(stream.getByText("No decisions recorded yet.")).toBeVisible();

      await stream.getByRole("combobox", { name: "Review status" }).selectOption("unreviewed");
      await expect(stream.getByText("Filters changed for this visit but could not be saved in this browser.")).toBeVisible();
    });
  });
}
