import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const OID = "ZTF18abujsbq";
const DATE = "2026-06-09";
const WORKSTATION = "/workstation/";
const CASE = `#case/${OID}`;

async function noBlockingAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
}

async function download(page: Page, name: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  const path = await file.path();
  if (!path) throw new Error(`No download for ${name}`);
  return { name: file.suggestedFilename(), text: await readFile(path, "utf8") };
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://aladin.cds.unistra.fr/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.A = { aladin: () => ({}) };" }),
  );
});

test("first visit leads with one case, and the tour opens only on request", async ({ page }) => {
  await page.goto(`${WORKSTATION}#queue`);
  const heading = page.getByRole("heading", { name: "The strangest thing in the sky last night", exact: true });
  await expect(heading).toBeInViewport();
  const lead = page.getByRole("region", { name: await heading.innerText() });
  const summary = lead.getByTestId("queue-lead-summary").locator("p");
  await expect(summary).toHaveCount(2);
  await expect(summary.nth(0)).toHaveText(/brightness.*magnitudes.*days\.$/);
  await expect(summary.nth(1)).toHaveText(/single smooth bump.*measurements\.$/);
  await expect(lead.getByRole("heading", { name: "Key evidence" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await noBlockingAxe(page);
  await page.getByRole("button", { name: "Start tour", exact: true }).click();
  const tour = page.getByRole("dialog", { name: "Step 1 of 3" });
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Skip tour" }).click();
  await expect(tour).toHaveCount(0);
  await lead.getByRole("link", { name: "Inspect full case" }).click();
  await expect(page).toHaveURL(new RegExp(`${CASE}$`));
});

test("case tools persist following and export links, citations, Atom and a local review packet", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${WORKSTATION}${CASE}`);
  await expect(page.getByText(`Case version: ${DATE}`, { exact: true })).toBeVisible();
  await noBlockingAxe(page);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Following", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Copy Permalink", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Permalink copied." })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL(`${WORKSTATION}${CASE}`, page.url()).href);
  await page.getByRole("button", { name: "Copy Dated Permalink", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Dated permalink copied." })).toBeVisible();
  const dated = await page.evaluate(() => navigator.clipboard.readText());
  expect(dated).toMatch(new RegExp(`${CASE}\\?v=${DATE}$`));
  await page.goto(dated);
  await expect(page.getByText(`Case version: ${DATE}`, { exact: true })).toBeVisible();
  await page.goto(dated.replace(DATE, "2000-01-01"));
  await expect(page.getByText(/requested case version.*is not available/)).toBeVisible();
  await page.goto(dated);

  await page.getByText("Cite Case", { exact: true }).click();
  await page.getByRole("button", { name: "Copy BibTeX", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "BibTeX copied." })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`@misc{argus_${OID}_${DATE}`);
  const bib = await download(page, "Download BibTeX");
  expect(bib.name).toBe(`${OID}.bib`);
  expect(bib.text).toContain("External catalog or broker source: Zwicky Transient Facility");
  await page.getByRole("button", { name: "Copy CSL-JSON", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "CSL-JSON copied." })).toBeVisible();
  expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toHaveProperty("type", "report");
  const csl = await download(page, "Download CSL-JSON");
  expect(JSON.parse(csl.text)).toHaveProperty("issued.date-parts", [[2026, 6, 9]]);

  const atom = await download(page, "Download Atom Feed (.xml)");
  expect(atom.name).toMatch(/\.xml$/);
  const entry = await page.evaluate((xml) => {
    const feed = new DOMParser().parseFromString(xml, "application/xml");
    return {
      namespace: feed.documentElement.namespaceURI,
      title: feed.querySelector("entry title")?.textContent,
      url: feed.querySelector("entry link")?.getAttribute("href"),
    };
  }, atom.text);
  expect(entry).toEqual({
    namespace: "http://www.w3.org/2005/Atom",
    title: `Argus case file: ${OID} — ${DATE}`,
    url: `https://greg-oyan.github.io/argus/workstation/${CASE}?v=${DATE}`,
  });
  const staticFeed = await page.request.get(`/examples/${OID}/feed.xml`);
  expect(staticFeed.ok()).toBeTruthy();
  expect(await staticFeed.text()).toContain(entry.url!);

  await expect(page.getByText("Local review packet only — Argus never submits to TNS, brokers, or any external astronomy reporting service.", { exact: true })).toBeVisible();
  const submissions: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD"].includes(request.method())) submissions.push(request.url());
  });
  const packet = await download(page, "Prepare Review Packet (local only)");
  expect(JSON.parse(packet.text)).toHaveProperty("submission_policy", "local_review_packet_only_never_submits_to_external_services");
  expect(submissions).toEqual([]);
  await page.getByRole("button", { name: /Back to sky/ }).click();
  const followed = await download(page, "Export followed objects (1)");
  expect(JSON.parse(followed.text)).toEqual([{ oid: OID, permalink: CASE }]);
});

test("classroom gates Argus's assessment until a local explanation is saved and exports edits", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${WORKSTATION}?mode=classroom${CASE}`);
  const toggle = page.getByRole("button", { name: "Classroom Mode", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const prompt = page.getByLabel("Write your own explanation of the light curve and evidence before seeing Argus's summary.");
  const student = page.getByRole("region", { name: "Student explanation" });
  const summary = page.getByRole("region", { name: "Argus's summary" });
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId("light-curve-panel")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Why was it flagged?" })).toHaveCount(0);
  await expect(page.getByTestId("story-expert-toggle")).toHaveCount(0);
  await expect(page.getByTestId("assessment-panel")).toHaveCount(0);
  await noBlockingAxe(page);
  const reveal = page.getByRole("button", { name: "Save & Reveal Argus's Summary" });
  await prompt.fill(" ");
  await reveal.click();
  await expect(student.getByRole("status")).toHaveText("Write an explanation before saving.");
  await expect(summary).toHaveCount(0);
  const explanation = "There are separated groups of observations, with gaps between them.";
  await prompt.fill(explanation);
  await reveal.click();
  await expect(student.getByText(explanation)).toBeVisible();
  await expect(summary.getByRole("heading", { name: "Why was it flagged?" })).toBeVisible();
  const left = await student.boundingBox();
  const right = await summary.boundingBox();
  expect(left && right && left.x + left.width <= right.x && left.y === right.y).toBeTruthy();
  await noBlockingAxe(page);

  await student.getByRole("button", { name: "Edit explanation" }).click();
  const edited = "There are long gaps, so a single peak may not explain the available measurements.";
  await prompt.fill(edited);
  await student.getByRole("button", { name: "Save Changes" }).click();
  await expect(student.getByText(edited)).toBeVisible();
  const exported = await download(page, "Export Classroom Notes (JSON)");
  const notes = JSON.parse(exported.text);
  expect(Object.keys(notes).every((key) => /^ZTF18abujsbq:\d{4}-\d\d-\d\dT/.test(key))).toBe(true);
  expect(Object.values(notes)).toEqual(expect.arrayContaining([
    expect.objectContaining({ explanation, oid: OID }),
    expect.objectContaining({ explanation: edited, oid: OID }),
  ]));
  await page.reload();
  await expect(student.getByText(edited)).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(summary).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Why was it flagged?" })).toBeVisible();
});
