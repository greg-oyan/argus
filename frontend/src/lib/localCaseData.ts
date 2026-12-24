export const FOLLOWED_KEY = "argus.followedObjects.v1";
export const CLASSROOM_KEY = "argus.classroomNotes.v1";

export interface ClassroomNote {
  oid: string;
  case_version?: string | null;
  saved_at: string;
  explanation: string;
}

type Notes = Record<string, ClassroomNote>;

function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, data: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function readFollowed(): string[] {
  const value = read(FOLLOWED_KEY);
  return Array.isArray(value) ? Array.from(new Set(value.filter((item): item is string => typeof item === "string"))) : [];
}

export function writeFollowed(oids: string[]): boolean {
  return write(FOLLOWED_KEY, oids);
}

export function readNotes(): Notes {
  const value = read(CLASSROOM_KEY);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, note]) =>
    note && typeof note === "object" && typeof note.oid === "string"
    && typeof note.saved_at === "string" && typeof note.explanation === "string" && note.explanation.trim(),
  ));
}

export function notesForCase(oid: string, caseVersion: string | null): Notes {
  return Object.fromEntries(Object.entries(readNotes()).filter(([, note]) =>
    note.oid === oid && note.case_version === caseVersion,
  ));
}

export function mostRecentNote(oid: string, caseVersion: string | null): ClassroomNote | undefined {
  return Object.values(notesForCase(oid, caseVersion))
    .sort((a, b) => b.saved_at.localeCompare(a.saved_at))[0];
}

export function saveNote(oid: string, caseVersion: string | null, explanation: string): ClassroomNote | undefined {
  const saved_at = new Date().toISOString();
  const note = { oid, case_version: caseVersion, explanation, saved_at };
  return write(CLASSROOM_KEY, { ...readNotes(), [`${oid}:${saved_at}`]: note }) ? note : undefined;
}

export function downloadText(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(filename: string, value: unknown): void {
  downloadText(filename, JSON.stringify(value, null, 2) + "\n", "application/json");
}
