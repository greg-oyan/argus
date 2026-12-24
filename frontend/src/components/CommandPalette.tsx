import { useEffect, useId, useMemo, useState } from "react";
import type { CaseFileDetailMap, CasefileIndexEntry } from "../types/casefile";
import { WorkstationDialog } from "./WorkstationDialog";

export interface PaletteAction {
  label: string;
  shortcut?: string;
  run: () => void;
}

interface Result extends PaletteAction {
  id: string;
  description?: string;
  search: string;
}

function match(token: string, text: string): number {
  const start = text.indexOf(token);
  if (start >= 0) return start === 0 ? 0 : 1;
  let next = 0;
  for (const char of text) {
    if (char === token[next] && ++next === token.length) return 2;
  }
  return Infinity;
}

export function CommandPalette({ actions, entries, details, classroom, onOpenCase, onClose }: {
  actions: PaletteAction[];
  entries: CasefileIndexEntry[];
  details: CaseFileDetailMap;
  classroom: boolean;
  onOpenCase: (oid: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const listId = useId();
  const results = useMemo(() => {
    const items: Result[] = [
      ...actions.map((action) => ({ ...action, id: action.label, search: action.label + " " + (action.shortcut ?? "") })),
      ...entries.map((entry) => {
        const detail = details[entry.oid];
        const description = classroom ? undefined : entry.short_summary || entry.headline;
        const metadata = classroom ? "" : JSON.stringify([
          entry.classification_metadata, detail?.classification_metadata, detail?.classification,
          detail?.source_survey, detail?.source_provenance, detail?.cross_survey_context?.sources,
        ]);
        return {
          id: entry.oid, label: entry.oid, description,
          search: [entry.oid, description, classroom ? undefined : entry.headline, metadata].join(" "),
          run: () => onOpenCase(entry.oid),
        };
      }),
    ];
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return items.map((item) => ({
      item, score: tokens.reduce((sum, token) => sum + match(token, item.search.toLowerCase()), 0),
    })).filter(({ score }) => Number.isFinite(score)).sort((a, b) => a.score - b.score).map(({ item }) => item);
  }, [actions, classroom, details, entries, onOpenCase, query]);
  const active = Math.min(selected, results.length - 1);
  const activeId = active < 0 ? undefined : `${listId}-${active}`;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  return (
    <WorkstationDialog onClose={onClose} title="Command palette">
      <label className="mt-3 block text-sm font-semibold" htmlFor={`${listId}-input`}>Search objects and commands</label>
      <input
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded="true"
        autoComplete="off"
        className="argus-focus-visible mt-2 w-full border border-workstation-line bg-workstation-bg p-2 text-white placeholder:text-workstation-muted"
        data-initial-focus
        id={`${listId}-input`}
        onChange={(event) => { setQuery(event.target.value); setSelected(0); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !results.length) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setSelected((active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            results[active]?.run();
          }
        }}
        placeholder="Object ID or command"
        role="combobox"
        value={query}
      />
      <div aria-label="Search results" className="mt-2 max-h-[43dvh] overflow-auto" id={listId} role="listbox">
        {results.map((item, i) => (
          <div
            aria-selected={i === active}
            className="flex cursor-pointer items-start justify-between gap-3 border-b border-workstation-line p-2 aria-selected:bg-workstation-accent/15 hover:bg-workstation-accent/15"
            id={`${listId}-${i}`}
            key={item.id}
            onClick={item.run}
            onMouseDown={(event) => event.preventDefault()}
            role="option"
          >
            <span className="min-w-0 break-words">
              <span className="block font-medium text-white">{item.label}</span>
              {item.description && <span className="block text-sm text-workstation-muted">{item.description}</span>}
            </span>
            {item.shortcut && <kbd className="shrink-0 border border-workstation-line px-1 text-sm">{item.shortcut}</kbd>}
          </div>
        ))}
      </div>
      {!results.length && <p className="mt-2 text-sm" role="status">No matching objects or commands. Try a different search.</p>}
    </WorkstationDialog>
  );
}
