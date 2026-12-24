import { useEffect, useId, useMemo, useState } from "react";
import {
  DEFAULT_REVIEW_FILTERS,
  REVIEW_STATUSES,
  isReviewStatus,
  readReviewFilters,
  readReviewHistory,
  writeReviewFilters,
  writeReviewHistory,
  type ReviewDecision,
  type ReviewFilters,
  type ReviewHistoryEntry,
} from "../../lib/localCaseData";
import { plainHeadline } from "../../lib/plainLanguage";
import { useInvestigationStore } from "../../stores/investigationStore";
import type { CasefileIndexEntry } from "../../types/casefile";

const DECISION_ACTIONS = [
  { decision: "follow-up", label: "Follow up", key: "1" },
  { decision: "needs-check", label: "Needs check", key: "2" },
  { decision: "routine", label: "Routine", key: "3" },
  { decision: "skipped", label: "Skip", key: "S" },
] as const;

const STATUS_LABELS: Record<ReviewFilters["status"], string> = {
  all: "All",
  unreviewed: "Unreviewed",
  "follow-up": "Follow up",
  "needs-check": "Needs check",
  routine: "Routine",
  skipped: "Skipped",
};

const target = "argus-focus-visible inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 border px-3 py-2 text-sm text-white";
const control = `${target} border-workstation-line bg-workstation-bg hover:border-workstation-accent disabled:cursor-not-allowed disabled:opacity-50`;
const primary = `${target} border-workstation-accent bg-workstation-accent/15 font-semibold hover:bg-workstation-accent/25`;
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });

interface ReviewStreamPanelProps {
  entries: CasefileIndexEntry[];
  classroom: boolean;
  sample: boolean;
  shortcutsEnabled: boolean;
  onOpenCase: (oid: string) => void;
}

function matchesFilters(oid: string, decision: ReviewDecision | undefined, filters: ReviewFilters) {
  return oid.toLowerCase().includes(filters.search.trim().toLowerCase())
    && (filters.status === "all" || filters.status === (decision ?? "unreviewed"));
}

function Key({ children }: { children: string }) {
  return <kbd aria-hidden="true" className="min-w-5 border border-workstation-line px-1 text-center font-mono text-xs text-workstation-text">{children}</kbd>;
}

export function ReviewStreamPanel({ entries, classroom, sample, shortcutsEnabled, onOpenCase }: ReviewStreamPanelProps) {
  const title = useId();
  const [filters, setFilters] = useState(readReviewFilters);
  const [history, setHistory] = useState(readReviewHistory);
  const [selectedOid, setSelectedOid] = useState(() => useInvestigationStore.getState().selectedOid);
  const [clearedHistory, setClearedHistory] = useState<ReviewHistoryEntry[] | null>(null);
  const [notice, setNotice] = useState("");
  const latest = useMemo(() => {
    const decisions = new Map<string, ReviewDecision>();
    for (const { oid, decision } of history) {
      if (!decisions.has(oid)) decisions.set(oid, decision);
    }
    return decisions;
  }, [history]);
  const matching = entries.filter(({ oid }) => matchesFilters(oid, latest.get(oid), filters));
  const position = Math.max(0, matching.findIndex(({ oid }) => oid === selectedOid));
  const active = matching[position];
  const activeDecision = active && latest.get(active.oid);
  const reviewed = entries.filter(({ oid }) => {
    const decision = latest.get(oid);
    return decision && decision !== "skipped";
  }).length;
  const availableOids = new Set(entries.map(({ oid }) => oid));

  function changeFilters(next: ReviewFilters, oid: string | null = null) {
    setFilters(next);
    setSelectedOid(oid);
    setNotice(writeReviewFilters(next) ? "" : "Filters changed for this visit but could not be saved in this browser.");
  }

  function move(delta: number) {
    const next = matching[position + delta];
    if (next) setSelectedOid(next.oid);
  }

  function saveHistory(next: ReviewHistoryEntry[], message: string) {
    if (!writeReviewHistory(next)) {
      setNotice("Review history could not be saved in this browser. No decision was changed.");
      return false;
    }
    setHistory(next);
    setNotice(message);
    return true;
  }

  function recordDecision(decision: ReviewDecision) {
    if (!active) return;
    const { oid } = active;
    const next = matching[position + 1];
    const wasRemoved = !matchesFilters(oid, decision, filters);
    const selected = next ?? (wasRemoved ? matching[position - 1] : active);
    const outcome = decision === "skipped" ? "Skipped" : `Saved: ${STATUS_LABELS[decision]}`;
    const onward = next ? ` Next: ${next.oid}.` : selected ? " End of the filtered queue." : " No matching cases remain.";
    if (saveHistory([{ oid, decision, saved_at: new Date().toISOString() }, ...readReviewHistory()], `${outcome} for ${oid}.${onward}`)) {
      setClearedHistory(null);
      setSelectedOid(selected?.oid ?? null);
    }
  }

  function clearHistory() {
    const current = readReviewHistory();
    if (saveHistory([], "Decision history cleared.")) setClearedHistory(current);
  }

  function undo() {
    const current = readReviewHistory();
    if (clearedHistory) {
      const restored = [...current, ...clearedHistory].sort((a, b) => Date.parse(b.saved_at) - Date.parse(a.saved_at));
      if (saveHistory(restored, "Decision history restored.")) setClearedHistory(null);
      return;
    }
    const [last] = history;
    if (!last) return;
    const index = current.findIndex(({ oid, decision, saved_at }) =>
      oid === last.oid && decision === last.decision && saved_at === last.saved_at,
    );
    if (index === -1) {
      setHistory(current);
      setNotice("That decision was already removed.");
      return;
    }
    current.splice(index, 1);
    if (saveHistory(current, `Decision undone for ${last.oid}.`)) setSelectedOid(last.oid);
  }

  function jumpTo(oid: string) {
    if (matchesFilters(oid, latest.get(oid), filters)) setSelectedOid(oid);
    else changeFilters(DEFAULT_REVIEW_FILTERS, oid);
  }

  useEffect(() => {
    if (!shortcutsEnabled) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [role='textbox'], dialog, [role='dialog'], [role='alertdialog']")) return;
      if (target instanceof HTMLElement && target.isContentEditable) return;
      if (document.querySelector("dialog[open], [role='dialog'][aria-modal='true'], [role='alertdialog'][aria-modal='true']")) return;

      const key = event.key.toUpperCase();
      if (key === "J" || key === "K") {
        event.preventDefault();
        move(key === "J" ? 1 : -1);
        return;
      }
      const action = DECISION_ACTIONS.find((item) => item.key === key);
      if (action) {
        event.preventDefault();
        recordDecision(action.decision);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  return (
    <section aria-labelledby={title} className="border-b border-workstation-line bg-workstation-panel px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold text-white" id={title}>Review stream</h2>
            <p className="mt-1 text-sm text-workstation-text">{sample ? "Sample case files. " : ""}Review cases without sky imagery. Decisions stay in this browser.</p>
          </div>
          <p className="font-mono text-sm text-workstation-text">
            <span>{active ? position + 1 : 0} / {matching.length}</span> · {reviewed} reviewed
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm text-workstation-text">
            Review status
            <select
              className={control}
              onChange={(event) => {
                const status = event.target.value;
                if (isReviewStatus(status)) changeFilters({ ...filters, status });
              }}
              value={filters.status}
            >
              {REVIEW_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-workstation-text sm:flex-none">
            Search object ID
            <input className={`${control} w-full`} onChange={(event) => changeFilters({ ...filters, search: event.target.value })} type="search" value={filters.search} />
          </label>
        </div>
        {active ? (
          <div className="space-y-3 border border-workstation-line bg-workstation-bg/60 p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-mono font-semibold text-workstation-accent">{active.oid}</h3>
                {!classroom ? <p className="mt-1 text-sm text-workstation-text">{plainHeadline(active)}</p> : null}
                <p className="mt-1 text-sm text-workstation-text">{STATUS_LABELS[activeDecision ?? "unreviewed"]}</p>
              </div>
              <button className={primary} onClick={() => onOpenCase(active.oid)} type="button">Open case file</button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Review navigation">
              <button aria-keyshortcuts="K" className={control} disabled={position === 0} onClick={() => move(-1)} type="button">Prev <Key>K</Key></button>
              <button aria-keyshortcuts="J" className={control} disabled={position + 1 === matching.length} onClick={() => move(1)} type="button">Next <Key>J</Key></button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Review decisions">
              {DECISION_ACTIONS.map(({ decision, label, key }) => (
                <button aria-keyshortcuts={key} className={control} key={decision} onClick={() => recordDecision(decision)} type="button">{label} <Key>{key}</Key></button>
              ))}
            </div>
          </div>
        ) : (
          <div className="border border-dashed border-workstation-line p-4">
            <p className="mb-3 text-sm text-workstation-text">No case files match the current filters.</p>
            <button className={primary} onClick={() => changeFilters(DEFAULT_REVIEW_FILTERS)} type="button">Reset filters</button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <p aria-live="polite" aria-atomic="true" className="text-sm text-workstation-text">{notice}</p>
          {history.length > 0 || clearedHistory ? (
            <button className={control} onClick={undo} type="button">Undo</button>
          ) : null}
        </div>
        <div className="border-t border-workstation-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-white">Decision history</h3>
            {history.length > 0 ? <button className={control} onClick={clearHistory} type="button">Clear history</button> : null}
          </div>
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-workstation-text">No decisions recorded yet.</p>
          ) : (
            <ol aria-label="Decision history" className="mt-2 max-h-48 divide-y divide-workstation-line overflow-auto" tabIndex={0}>
              {history.map(({ oid, decision, saved_at }, index) => (
                <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1 text-sm text-workstation-text" key={`${oid}:${saved_at}:${history.length - index}`}>
                  <button aria-label={`Jump to ${oid}`} className={`${control} font-mono`} disabled={!availableOids.has(oid)} onClick={() => jumpTo(oid)} type="button">{oid}</button>
                  <span>{STATUS_LABELS[decision]}</span>
                  <time dateTime={saved_at}>{timestamp.format(new Date(saved_at))}</time>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
