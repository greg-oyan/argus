import type { CaseFileDetail } from "../types/casefile";

const WORKSTATION_URL = "https://greg-oyan.github.io/argus/workstation/";
export const REVIEW_PACKET_NOTICE = "Local review packet only — Argus never submits to TNS, brokers, or any external astronomy reporting service.";

export type CaseExportInput = Pick<CaseFileDetail, "oid" | "generated_at" | "source_date"
  | "source_survey" | "source_provenance" | "classification_metadata">;

export function caseVersionDate(casefile: Pick<CaseExportInput, "generated_at" | "source_date">): string | undefined {
  for (const value of [casefile.generated_at, casefile.source_date]) {
    const date = value?.slice(0, 10);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const time = new Date(`${date}T00:00:00Z`);
    if (Number.isFinite(time.getTime()) && time.toISOString().startsWith(date)) return date;
  }
}

export function buildPermalink(oid: string, versionDate?: string): string {
  return `#case/${encodeURIComponent(oid)}${versionDate ? `?v=${encodeURIComponent(versionDate)}` : ""}`;
}

function externalSource(casefile: CaseExportInput): string {
  const source = casefile.classification_metadata?.source || casefile.source_provenance?.broker;
  if (source) return source;
  if (casefile.source_survey?.toLowerCase() === "ztf" || /^ZTF\d{2}[a-z]{7}$/.test(casefile.oid)) {
    return "Zwicky Transient Facility (ZTF), via ALeRCE";
  }
  return casefile.source_survey || "Not recorded";
}

function citationFields(casefile: CaseExportInput) {
  const date = caseVersionDate(casefile);
  const url = new URL(buildPermalink(casefile.oid, date), WORKSTATION_URL).href;
  return {
    date,
    url,
    title: `Argus case file: ${casefile.oid}`,
    note: `External catalog or broker source: ${externalSource(casefile)}`,
  };
}

const xmlCharacters: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
function xml(value: string): string {
  return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, "").replace(/[&<>"']/g, (character) => xmlCharacters[character]);
}

export function buildAtomFeedXml(casefile: CaseExportInput): string {
  const { date, title, note, url } = citationFields(casefile);
  if (!date) throw new Error("A case version date is required to build an Atom feed.");
  const updated = casefile.generated_at ? new Date(casefile.generated_at) : null;
  const timestamp = updated && Number.isFinite(updated.getTime()) ? updated.toISOString() : `${date}T00:00:00Z`;
  const canonical = xml(new URL(buildPermalink(casefile.oid), WORKSTATION_URL).href);
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${xml(title)}</title>
  <id>${canonical}</id>
  <link rel="alternate" href="${canonical}"/>
  <updated>${timestamp}</updated>
  <author><name>Argus</name></author>
  <entry>
    <title>${xml(`${title} — ${date}`)}</title>
    <id>${xml(url)}</id>
    <link rel="alternate" href="${xml(url)}"/>
    <updated>${timestamp}</updated>
    <summary>${xml(note)}. Evidence for human review.</summary>
  </entry>
</feed>
`;
}

const bibtexCharacters: Record<string, string> = {
  "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "%": "\\%", "&": "\\&", "#": "\\#",
  "_": "\\_", "$": "\\$", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
};

function bibtex(value: string): string {
  return value.replace(/\s+/g, " ").replace(/[\\{}%&#_$~^]/g, (character) => bibtexCharacters[character]);
}

export function buildBibtexCitation(casefile: CaseExportInput): string {
  const { date, title, note, url } = citationFields(casefile);
  const key = `argus_${casefile.oid.replace(/[^a-z\d_-]/gi, "_")}_${date ?? "undated"}`;
  return `@misc{${key},
  author = {{Argus}},
  title = {${bibtex(title)}},
${date ? `  year = {${date.slice(0, 4)}},\n  date = {${date}},\n` : ""}  howpublished = {Case file for human review},
  url = {${url}},
  note = {${bibtex(note)}}
}
`;
}

export function buildCslJsonCitation(casefile: CaseExportInput) {
  const { date, title, note, url } = citationFields(casefile);
  return {
    id: `argus_${casefile.oid}_${date ?? "undated"}`,
    type: "report",
    title,
    author: [{ literal: "Argus" }],
    publisher: "Argus",
    number: casefile.oid,
    ...(date ? { issued: { "date-parts": [date.split("-").map(Number)] } } : {}),
    URL: url,
    note,
  };
}

export function buildReviewPacket<T extends CaseExportInput & Pick<CaseFileDetail, "classification">>(casefile: T, studentNote?: string) {
  return {
    version: 1,
    submission_policy: "local_review_packet_only_never_submits_to_external_services",
    notice: REVIEW_PACKET_NOTICE,
    oid: casefile.oid,
    case_version: caseVersionDate(casefile) ?? null,
    permalink: citationFields(casefile).url,
    evidence: { ...casefile, classification: casefile.classification ?? null },
    ...(studentNote?.trim() ? { student_note: studentNote } : {}),
  };
}
