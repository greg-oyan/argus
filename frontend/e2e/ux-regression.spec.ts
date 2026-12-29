import { expect, test } from "@playwright/test";

const WORKSTATION = "/workstation/";
const QUEUE = "#queue";
const CASE_ID = "ZTF18abujsbq";
const CASE = `#case/${CASE_ID}`;
const ADJACENT_CASE = "#case/ZTF18abbdazk";
const SAMPLE_HEADING = "A strange object worth a second look";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.A = { aladin: () => ({}) };" }),
  );
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("queue shows the sample lead, toggles classroom mode, and opens a listed case", async ({ page }) => {
      await page.goto(`${WORKSTATION}${QUEUE}`);
      await expect(page).toHaveURL(`${WORKSTATION}${QUEUE}`);
      const lead = page.getByRole("region", { name: SAMPLE_HEADING });
      await expect(lead.getByRole("heading", { name: SAMPLE_HEADING })).toBeVisible();
      await expect(lead.getByText(/Sample case · ZTF18abujsbq/i)).toBeVisible();

      const menu = page.getByRole("button", { name: "Workstation menu" });
      if (viewport.width < 768) await menu.click();
      const classroom = viewport.width < 768
        ? page.getByRole("group", { name: "Workstation menu actions" }).getByRole("button", { name: "Classroom Mode", exact: true })
        : page.getByRole("button", { name: "Classroom Mode", exact: true });
      await expect(classroom).toHaveAttribute("aria-pressed", "false");
      await classroom.click();
      await expect(classroom).toHaveAttribute("aria-pressed", "true");
      await expect(lead.getByTestId("queue-lead-summary")).toContainText("write your own explanation");
      await classroom.click();
      await expect(classroom).toHaveAttribute("aria-pressed", "false");
      await expect(lead.getByTestId("queue-lead-summary")).not.toContainText("write your own explanation");
      if (viewport.width < 768) await menu.click();

      await page.getByRole("button", { name: "Browse case files" }).click();
      const caseButton = page.getByRole("button", { name: new RegExp(CASE_ID) });
      await expect(caseButton).toBeVisible();
      await caseButton.click();
      await expect(page).toHaveURL(`${WORKSTATION}${CASE}`);
      await expect(page.getByTestId("story-root")).toBeVisible();
    });

    test("direct case link shows evidence and exports, navigates cases, and Escape returns to the queue", async ({ page }) => {
      await page.goto(`${WORKSTATION}${CASE}`);
      await expect(page).toHaveURL(`${WORKSTATION}${CASE}`);
      const story = page.getByTestId("story-root");
      const heading = story.getByRole("heading", { level: 1 });
      await expect(heading).toHaveText("Complex brightness pattern with no clear standard explanation");
      await expect(story.getByTestId("light-curve-panel")).toBeVisible();

      const exports = story.getByRole("region", { name: "Case links and exports" });
      await expect(exports.getByRole("button", { name: "Follow", exact: true })).toBeEnabled();
      await expect(exports.getByRole("button", { name: "Copy Permalink", exact: true })).toBeEnabled();

      const menu = page.getByRole("button", { name: "Workstation menu" });
      const caseNavigation = viewport.width < 768
        ? page.getByRole("banner").getByRole("group", { name: "Workstation menu actions" })
        : story;
      if (viewport.width < 768) await menu.click();
      const previous = caseNavigation.getByRole("button", { name: "Previous flagged object" });
      const next = caseNavigation.getByRole("button", { name: "Next flagged object" });
      await expect(previous).toBeDisabled();
      await next.click();
      await expect(page).toHaveURL(`${WORKSTATION}${ADJACENT_CASE}`);
      if (viewport.width < 768) await menu.click();
      await previous.click();
      await expect(page).toHaveURL(`${WORKSTATION}${CASE}`);
      await expect(heading).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(`${WORKSTATION}${QUEUE}`);
      await expect(page.getByRole("heading", { name: SAMPLE_HEADING })).toBeVisible();
    });
  });
}
