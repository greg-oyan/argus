import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_REVIEW_FILTERS,
  REVIEW_FILTERS_KEY,
  REVIEW_HISTORY_KEY,
  readReviewFilters,
  readReviewHistory,
  writeReviewFilters,
  writeReviewHistory,
  type ReviewHistoryEntry,
} from "./localCaseData";

const entry: ReviewHistoryEntry = {
  oid: "ZTF18abujsbq",
  decision: "needs-check",
  saved_at: "2026-12-01T06:00:00.000Z",
};

describe("local review data", () => {
  const values = new Map<string, string>();
  const getItem = vi.fn((key: string) => values.get(key) ?? null);
  const setItem = vi.fn((key: string, value: string) => values.set(key, value));

  beforeEach(() => {
    values.clear();
    vi.stubGlobal("window", { localStorage: { getItem, setItem } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to no review history and no filters", () => {
    expect(readReviewHistory()).toEqual([]);
    expect(readReviewFilters()).toEqual(DEFAULT_REVIEW_FILTERS);
  });

  it("preserves newest-first decisions and can clear saved history", () => {
    const newer: ReviewHistoryEntry = { ...entry, decision: "skipped", saved_at: "2026-12-01T07:00:00.000Z" };
    expect(writeReviewHistory([newer, entry])).toBe(true);
    expect(readReviewHistory()).toEqual([newer, entry]);
    expect(writeReviewHistory([])).toBe(true);
    expect(readReviewHistory()).toEqual([]);
  });

  it("round-trips status and search filters", () => {
    const filters = { status: "needs-check", search: "ztf18" } as const;
    expect(writeReviewFilters(filters)).toBe(true);
    expect(readReviewFilters()).toEqual(filters);
  });

  it("ignores malformed JSON and invalid records or fields", () => {
    values.set(REVIEW_HISTORY_KEY, "{");
    values.set(REVIEW_FILTERS_KEY, "{");
    expect(readReviewHistory()).toEqual([]);
    expect(readReviewFilters()).toEqual(DEFAULT_REVIEW_FILTERS);

    values.set(REVIEW_HISTORY_KEY, JSON.stringify([
      null,
      { ...entry, oid: "" },
      { ...entry, decision: "unknown" },
      { ...entry, saved_at: "invalid" },
      entry,
    ]));
    values.set(REVIEW_FILTERS_KEY, JSON.stringify({ status: "unknown", search: "ztf18" }));
    expect(readReviewHistory()).toEqual([entry]);
    expect(readReviewFilters()).toEqual({ status: "all", search: "ztf18" });

    values.set(REVIEW_FILTERS_KEY, JSON.stringify({ status: "routine", search: 42 }));
    expect(readReviewFilters()).toEqual({ status: "routine", search: "" });
  });

  it("reports write failures and falls back safely when local storage cannot be read", () => {
    const unavailable = () => { throw new Error("Storage unavailable"); };
    getItem.mockImplementationOnce(unavailable).mockImplementationOnce(unavailable);
    setItem.mockImplementationOnce(unavailable).mockImplementationOnce(unavailable);
    expect(readReviewHistory()).toEqual([]);
    expect(readReviewFilters()).toEqual(DEFAULT_REVIEW_FILTERS);
    expect(writeReviewHistory([entry])).toBe(false);
    expect(writeReviewFilters(DEFAULT_REVIEW_FILTERS)).toBe(false);
  });
});
