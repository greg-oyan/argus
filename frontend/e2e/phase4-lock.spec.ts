import { expect, test } from "@playwright/test";

const CASE_ID = "ZTF18abujsbq";
const WORKSTATION = "/workstation/?nointro=1";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.A = { aladin: () => ({}) };" }),
  );
});

test("the queue opens a case with evidence and assessment, then returns to the queue", async ({ page }) => {
  await page.goto(`${WORKSTATION}#queue`);
  await expect(page).toHaveURL(/#queue$/);

  const browse = page.getByRole("button", { name: "Browse case files" });
  await browse.click();
  const card = page.getByRole("button", { name: new RegExp(CASE_ID) });
  await expect(card).toBeVisible();
  await card.click();

  await expect(page).toHaveURL(new RegExp(`#case/${CASE_ID}$`));
  const story = page.getByTestId("story-root");
  await expect(story.getByRole("heading", { name: "Why was it flagged?" })).toBeVisible();
  await expect(story.getByTestId("light-curve-panel")).toBeVisible();
  await story.getByTestId("story-expert-toggle").click();
  const assessment = story.getByTestId("assessment-panel");
  await expect(assessment).toBeVisible();
  await expect(assessment.getByText("Evidence Triage Assessment", { exact: true })).toBeVisible();
  await expect(assessment.getByText(/^\d+\/10$/)).toBeVisible();

  await story.getByRole("button", { name: /Back to sky/ }).click();
  await expect(page).toHaveURL(/#queue$/);
  await expect(story).toHaveCount(0);
  await expect(browse).toBeVisible();
});

test("a direct case hash opens the same case without entering the queue", async ({ page }) => {
  await page.goto(`${WORKSTATION}#case/${CASE_ID}`);

  await expect(page).toHaveURL(new RegExp(`#case/${CASE_ID}$`));
  await expect(page).toHaveTitle(`Argus — ${CASE_ID}`);
  await expect(page.getByRole("heading", { name: "What is this?" })).toBeVisible();
  await expect(page.getByTestId("light-curve-panel")).toBeVisible();
});

test("the landing page links to the workstation and time-machine benchmark", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Argus", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the sky →", exact: true }))
    .toHaveAttribute("href", "workstation/");
  await expect(page.getByRole("link", { name: "Time-Machine Benchmark", exact: true }))
    .toHaveAttribute("href", "timemachine/index.html");
});
