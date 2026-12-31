import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function expectNoSeriousAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const blocking = violations.filter(({ impact }) => impact === "serious" || impact === "critical");
  expect(
    blocking.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) })),
  ).toEqual([]);
}

async function expectPipelineFunnel(page: Page, lastRun: string) {
  const funnel = page.getByRole("region", { name: "Pipeline Funnel" });
  await expect(funnel).toBeVisible();
  for (const label of ["Alerts seen", "Objects examined", "Cases built", "Cases worth a look"]) {
    await expect(funnel.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(funnel.getByText("Last successful run:", { exact: false })).toContainText(lastRun);
}

test("the workstation queue and opened case have no serious or critical axe violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.A = { aladin: () => ({}) };" }),
  );
  await page.goto("/workstation/?nointro=1");

  await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
  await page.getByRole("button", { name: "Browse case files" }).click();
  const caseButton = page.getByRole("button", { name: /ZTF18abujsbq/ });
  await expect(caseButton).toBeVisible();
  // No run has been recorded, so there are no counts to show.
  await expect(page.getByRole("region", { name: "Pipeline Funnel" })).toHaveCount(0);
  await expectNoSeriousAxeViolations(page);
  await caseButton.click();

  await expect(page).toHaveURL(/#case\/ZTF18abujsbq$/);
  await expect(page.getByTestId("story-root")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
  await expect(page.getByTestId("light-curve-panel")).toBeVisible();
  await expectNoSeriousAxeViolations(page);
});

test("landing and review pages show accessible funnel data and handle an unavailable index", async ({ page }) => {
  await page.goto("/examples/index.html");
  await expectPipelineFunnel(page, "Not yet recorded");
  await expectNoSeriousAxeViolations(page);

  await page.route("**/examples/index.json", (route) => route.fulfill({ json: {
    last_successful_run: "2026-12-01T06:00:00Z",
    pipeline_funnel: { alerts_seen: null, objects_examined: 0, cases_built: 3, cases_worth_a_look: 1 },
  } }));
  await page.goto("/");
  await expectPipelineFunnel(page, "1 Dec 2026, 06:00 UTC");
  await expect(page.getByRole("region", { name: "Pipeline Funnel" }).locator("dd")).toHaveText(["—", "0", "3", "1"]);
  await expectNoSeriousAxeViolations(page);

  await page.unroute("**/examples/index.json");
  await page.route("**/examples/index.json", (route) => route.fulfill({ status: 503 }));
  await page.reload();
  await expect(page.getByRole("link", { name: /Open the sky →/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pipeline Funnel" })).toHaveCount(0);
});

test("the landing page links to an accessible benchmark report", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Time-Machine Benchmark" }).click();
  await expect(page).toHaveURL(/\/timemachine\/index\.html$/);
  await expect(page.getByRole("heading", { name: "Argus time machine" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Simple amplitude baseline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download results JSON" })).toHaveAttribute("href", "results.json");
  await expectNoSeriousAxeViolations(page);
});

test("the case list works from the keyboard without sky imagery", async ({ page }) => {
  await page.route("https://aladin.cds.unistra.fr/**", (route) => route.abort());
  await page.goto("/workstation/");
  await expect(page.getByText("Sky imagery offline")).toBeVisible();

  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await retry.focus();
  await page.keyboard.press("Tab");
  const firstCase = page.getByRole("button", { name: /ZTF18abujsbq/ });
  await expect(firstCase).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
});

test("the workstation reports an empty case queue", async ({ page }) => {
  await page.route("**/examples/index.json", (route) => route.fulfill({ json: { entries: [] } }));
  await page.goto("/workstation/?nointro=1");
  await expect(page.getByRole("status")).toHaveText("No case files are queued for review.");
  await expect(page.getByRole("button", { name: "Browse case files" })).toHaveCount(0);
});

test("the workstation reports a case queue request error", async ({ page }) => {
  await page.route("**/examples/index.json", (route) => route.fulfill({ status: 503 }));
  await page.goto("/workstation/?nointro=1");
  await expect(page.getByRole("alert")).toHaveText("Unable to load case-file index (503).");
});

// Aladin Lite markers are drawn into a canvas by an external CDN script and are
// flaky to click in headless Chromium, so we navigate to a case by direct hash.
// The sky chrome assertion still confirms SkyMain mounted at the workstation
// root.
test("sky view loads and a case opens into the story view", async ({ page }) => {
  await page.goto("/workstation/?nointro=1");

  await expect(page.getByText("Argus", { exact: true }).first()).toBeVisible();

  await page.goto("/workstation/?nointro=1#case/ZTF18abujsbq");

  await expect(page.getByTestId("story-root")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Why was it flagged?" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "What would an astronomer check next?" }),
  ).toBeVisible();
  await expect(page.getByTestId("light-curve-panel")).toBeVisible();

  await page.getByTestId("story-expert-toggle").click();
  await expect(page.getByTestId("story-expert-content")).toBeVisible();
  await expect(page.getByTestId("assessment-panel")).toBeVisible();
});

test("story next/previous navigation renders the adjacent story without page errors", async ({ page }) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));

  await page.goto("/workstation/?nointro=1#case/ZTF18abujsbq");
  await expect(page.getByTestId("story-root")).toBeVisible();

  // The reported crash required the expert view open (its sky panel is the
  // second live Aladin consumer); keep it open while navigating.
  await page.getByTestId("story-expert-toggle").click();
  await expect(page.getByTestId("story-expert-content")).toBeVisible();
  await page.waitForTimeout(1000);

  await page.getByRole("button", { name: "Next flagged object" }).click();
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
  await expect(page.getByText("ZTF18abbdazk").first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(pageErrors).toEqual([]);

  await page.getByRole("button", { name: "Previous flagged object" }).click();
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
  await expect(page.getByText("ZTF18abujsbq").first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(pageErrors).toEqual([]);
});

test("story view stacks cleanly at 375px (mobile)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/workstation/?nointro=1#case/ZTF18abujsbq");

  await expect(page.getByTestId("story-root")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
  await expect(page.getByTestId("light-curve-panel")).toBeVisible();

  // Vertical layout: the story root should fit the viewport width and the
  // body should be scrollable vertically rather than horizontally.
  const root = page.getByTestId("story-root");
  const box = await root.boundingBox();
  expect(box?.width ?? 0).toBeLessThanOrEqual(375);
});
