import { describe, expect, it } from "vitest";
import { leadHeadline } from "./queueLead";

const now = new Date("2026-12-29T12:00:00.000Z");
const lastNight = "The strangest thing in the sky last night";
const secondLook = "A strange object worth a second look";

describe("leadHeadline", () => {
  it("uses the second-look headline for a fresh sample", () => {
    expect(leadHeadline({ sample: true, caseDate: "2026-12-29T10:00:00.000Z", now })).toBe(secondLook);
  });

  it("uses the last-night headline for a live case dated 20 hours ago", () => {
    expect(leadHeadline({ sample: false, caseDate: "2026-12-28T16:00:00.000Z", now })).toBe(lastNight);
  });

  it("uses the second-look headline for a live case dated 37 hours ago", () => {
    expect(leadHeadline({ sample: false, caseDate: "2026-12-27T23:00:00.000Z", now })).toBe(secondLook);
  });

  it.each([undefined, "not-a-date"])("uses the second-look headline without a valid date: %s", (caseDate) => {
    expect(leadHeadline({ sample: false, caseDate, now })).toBe(secondLook);
  });
});
