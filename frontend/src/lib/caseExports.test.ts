import { describe, expect, it, vi } from "vitest";
import {
  buildAtomFeedXml, buildBibtexCitation, buildCslJsonCitation, buildLightCurveCsv, buildPermalink, buildReviewPacket, caseVersionDate, isCaseView,
} from "./caseExports";

const casefile = {
  oid: "ZTF18abujsbq",
  generated_at: "2026-06-09T20:09:05+00:00",
  source_date: "2026-05-20",
  classification_metadata: { source: "Example catalog & index", class: "external label" },
  detection_count: 147,
};

describe("case exports", () => {
  it("builds canonical and dated links with encoded parts", () => {
    expect(buildPermalink(casefile.oid)).toBe("#case/ZTF18abujsbq");
    expect(buildPermalink(casefile.oid, "2026-06-09")).toBe("#case/ZTF18abujsbq?v=2026-06-09");
    expect(buildPermalink("X/Y?", "2026+06")).toBe("#case/X%2FY%3F?v=2026%2B06");
  });

  it("uses the generation date and falls back to a valid source date", () => {
    expect(caseVersionDate(casefile)).toBe("2026-06-09");
    expect(caseVersionDate({ ...casefile, generated_at: "2026-02-30" })).toBe("2026-05-20");
    expect(caseVersionDate({ source_date: "invalid" })).toBeUndefined();
  });

  it("includes the view in shared links without dropping the dated version", () => {
    expect(buildPermalink(casefile.oid, undefined, "chart")).toBe("#case/ZTF18abujsbq?view=chart");
    expect(buildPermalink(casefile.oid, undefined, "table")).toBe("#case/ZTF18abujsbq?view=table");
    expect(buildPermalink("X/Y?", "2026-06-09", "sources")).toBe("#case/X%2FY%3F?v=2026-06-09&view=sources");
    expect(isCaseView("table")).toBe(true);
    expect(isCaseView("invalid")).toBe(false);
    expect(isCaseView(null)).toBe(false);
  });

  it("exports observations with numeric precision, optional fields, and escaped flags", () => {
    expect(buildLightCurveCsv([
      { mjd: 58370.147916700225, band: "r", mag: 19.370323, magerr: 0, flags: 'flag, "quoted"' },
      { mjd: 58371, band: "g", mag: 20, magerr: null },
      { mjd: 58372, mag: Number.NaN, flags: "=example" },
    ])).toBe(
      'mjd,band,magnitude,uncertainty,flags\r\n58370.147916700225,r,19.370323,0,"flag, ""quoted"""\r\n'
      + "58371,g,20,,\r\n58372,,,,'=example\r\n",
    );
    expect(buildLightCurveCsv([])).toBe("mjd,band,magnitude,uncertainty,flags\r\n");
  });

  it("builds an Atom 1.0 feed with a single dated case and escapes catalog text", () => {
    const feed = buildAtomFeedXml(casefile);
    expect(feed).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(feed.match(/<entry>/g)).toHaveLength(1);
    expect(feed).toContain("<author><name>Argus</name></author>");
    expect(feed).toContain("<updated>2026-06-09T20:09:05.000Z</updated>");
    expect(feed).toContain('href="https://greg-oyan.github.io/argus/workstation/#case/ZTF18abujsbq?v=2026-06-09"');
    expect(feed).toContain("Example catalog &amp; index");
    expect(() => buildAtomFeedXml({ oid: "X" })).toThrow("version date");
  });

  it("cites Argus and the external source in BibTeX and CSL-JSON", () => {
    expect(buildBibtexCitation(casefile)).toContain("@misc{argus_ZTF18abujsbq_2026-06-09,");
    expect(buildBibtexCitation(casefile)).toContain("author = {{Argus}}");
    expect(buildBibtexCitation(casefile)).toContain("Example catalog \\& index");
    expect(buildCslJsonCitation(casefile)).toMatchObject({
      type: "report", author: [{ literal: "Argus" }],
      title: "Argus case file: ZTF18abujsbq",
      issued: { "date-parts": [[2026, 6, 9]] },
      URL: expect.stringContaining("#case/ZTF18abujsbq?v=2026-06-09"),
      note: expect.stringContaining("Example catalog & index"),
    });
    expect(buildCslJsonCitation({ oid: "X" })).not.toHaveProperty("issued");
  });

  it("creates a local-only review packet with optional notes and no network request", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network is disabled"));
    try {
      const packet = buildReviewPacket(casefile, "The gaps limit this comparison.");
      expect(JSON.parse(JSON.stringify(packet))).toMatchObject({
        oid: casefile.oid,
        case_version: "2026-06-09",
        submission_policy: "local_review_packet_only_never_submits_to_external_services",
        evidence: { ...casefile, classification: null },
        student_note: "The gaps limit this comparison.",
      });
      expect(buildReviewPacket(casefile)).not.toHaveProperty("student_note");
      const classification = { label: "reported label" };
      expect(buildReviewPacket({ ...casefile, classification }).evidence.classification).toEqual(classification);
      expect(buildReviewPacket({ ...casefile, classification: null }).evidence.classification).toBeNull();
      expect(buildReviewPacket({ oid: "X" }, " ")).toMatchObject({ case_version: null });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
