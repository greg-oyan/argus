import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import { ErrorBoundary, RouteErrorFallback } from "./components/ErrorBoundary";
import { CaseLoadingState } from "./components/case/CaseLoadingState";
import { CommandPalette, type PaletteAction } from "./components/CommandPalette";
import { ShortcutSheet } from "./components/ShortcutSheet";
import { SkyMain } from "./components/sky/SkyMain";
import { loadCasefileIndex } from "./lib/casefileIndex";
import { loadCaseFileDetail, loadCaseFileDetails } from "./lib/casefileLoader";
import { buildPermalink, caseVersionDate, isCaseView, type CaseView } from "./lib/caseExports";
import { mostRecentNote, readFollowed, writeFollowed } from "./lib/localCaseData";
import { useTheme } from "./lib/theme";
import { useInvestigationStore } from "./stores/investigationStore";
import type { CaseFileDetailMap, CasefileIndex, CasefileIndexEntry } from "./types/casefile";

const StoryRoute = lazy(() =>
  import("./routes/StoryRoute").then((module) => ({ default: module.StoryRoute })),
);

type Route =
  | { mode: "queue"; oid: null }
  | { mode: "case"; oid: string | null; version: string | null; view?: CaseView };

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#\/?/, "");
  const [path, query] = hash.split("?", 2);
  const [mode, encodedOid] = path.split("/");
  if (mode === "case") {
    let oid = encodedOid ?? "";
    try { oid = decodeURIComponent(oid); } catch { /* Keep the unmatched route. */ }
    const params = new URLSearchParams(query);
    const view = params.get("view");
    return { mode: "case", oid: oid || null, version: params.get("v"), view: isCaseView(view) ? view : undefined };
  }
  return { mode: "queue", oid: null };
}

function navigateToQueue() {
  window.location.hash = "queue";
}

function navigateToCase(oid: string) {
  window.location.hash = buildPermalink(oid);
}

function inClassroomMode() {
  return new URLSearchParams(window.location.search).get("mode") === "classroom";
}

function isEditable(target: EventTarget | null) {
  return target instanceof HTMLElement && (
    target.isContentEditable || Boolean(target.closest("input, textarea, select, [role='textbox']"))
  );
}

export default function App() {
  const [index, setIndex] = useState<CasefileIndex | null>(null);
  const [caseDetails, setCaseDetails] = useState<CaseFileDetailMap>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => readRoute());
  const [classroom, setClassroom] = useState(inClassroomMode);
  const [followed, setFollowed] = useState(readFollowed);
  const [overlay, setOverlay] = useState<"palette" | "shortcuts" | null>(null);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [toolsMenuAlignment, setToolsMenuAlignment] = useState<"left" | "right">("right");
  const [refresh, setRefresh] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const toolsMenuId = useId();
  const toolsMenuButtonRef = useRef<HTMLButtonElement>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();
  const selectedOid = useInvestigationStore((state) => state.selectedOid);
  const setSelectedOid = useInvestigationStore((state) => state.setSelectedOid);

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(readRoute());
      setClassroom(inClassroomMode());
      setToolsMenuOpen(false);
    };
    window.addEventListener("hashchange", handleHashChange);
    window.addEventListener("popstate", handleHashChange);
    if (!window.location.hash) {
      navigateToQueue();
    }
    return () => {
      window.removeEventListener("hashchange", handleHashChange);
      window.removeEventListener("popstate", handleHashChange);
    };
  }, []);

  function toggleClassroom() {
    const url = new URL(window.location.href);
    if (classroom) url.searchParams.delete("mode");
    else url.searchParams.set("mode", "classroom");
    window.history.replaceState(null, "", url);
    setClassroom(!classroom);
    setAnnouncement(classroom ? "Classroom mode off." : "Classroom mode on.");
  }

  function changeCaseView(view: CaseView) {
    if (route.mode !== "case") return;
    const oid = route.oid ?? selectedOid;
    if (!oid) return;
    const url = new URL(window.location.href);
    url.hash = buildPermalink(oid, route.version ?? undefined, view);
    window.history.replaceState(null, "", url);
    setRoute(readRoute());
    setAnnouncement(`${view[0].toUpperCase()}${view.slice(1)} view selected.`);
  }

  function retryIndex() {
    setError(null);
    setIsLoading(true);
    setAnnouncement("");
    setRefresh((value) => value + 1);
  }

  function retryCase(entry: CasefileIndexEntry) {
    const oid = entry.oid;
    setCaseDetails(({ [oid]: _failed, ...details }) => details);
    setAnnouncement("");
    void loadCaseFileDetail(entry).then((detail) => {
      setCaseDetails((details) => ({ ...details, [oid]: detail }));
      if (detail) setAnnouncement(`Case ${oid} reloaded.`);
    });
  }

  function toggleFollowed(oid: string) {
    const current = readFollowed();
    const next = current.includes(oid) ? current.filter((item) => item !== oid) : [...current, oid];
    if (!writeFollowed(next)) return false;
    setFollowed(next);
    return true;
  }

  useEffect(() => {
    let mounted = true;
    loadCasefileIndex()
      .then((data) => {
        if (!mounted) return;
        setIndex(data);
        setError(null);
        if (refresh && data.entries.length) setAnnouncement("Review queue reloaded.");
        if (!useInvestigationStore.getState().selectedOid && data.entries[0]) {
          setSelectedOid(data.entries[0].oid);
        }
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Unable to load case-file index.");
      })
      .finally(() => {
        if (mounted) {
          setIsLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [refresh, setSelectedOid]);

  useEffect(() => {
    if (!index) {
      setCaseDetails({});
      return;
    }
    let mounted = true;
    setCaseDetails({});
    loadCaseFileDetails(index.entries).then((details) => {
      if (mounted) {
        setCaseDetails(details);
      }
    });
    return () => {
      mounted = false;
    };
  }, [index]);

  useEffect(() => {
    if (route.mode === "case" && route.oid) {
      setSelectedOid(route.oid);
    }
  }, [route.mode, route.oid, setSelectedOid]);

  useEffect(() => { window.scrollTo(0, 0); }, [route.mode, route.oid]);

  useEffect(() => {
    if (route.mode === "case") {
      const oid = route.oid ?? selectedOid;
      document.title = oid ? `Argus — ${oid}` : "Argus — Case";
    } else {
      document.title = "Argus — Sky";
    }
  }, [route.mode, route.oid, selectedOid]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (!event.repeat && !event.altKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOverlay(overlay === "palette" ? null : "palette");
      } else if (!overlay && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === "?" && !isEditable(event.target)) {
        event.preventDefault();
        setOverlay("shortcuts");
      } else if (!overlay && toolsMenuOpen && !event.repeat && event.key === "Escape" && !isEditable(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        setToolsMenuOpen(false);
        toolsMenuButtonRef.current?.focus();
      } else if (!overlay && route.mode === "case" && event.key === "Escape" && !isEditable(event.target)) {
        event.preventDefault();
        navigateToQueue();
      }
    };
    window.addEventListener("keydown", handleShortcut, true);
    return () => window.removeEventListener("keydown", handleShortcut, true);
  }, [overlay, route.mode, toolsMenuOpen]);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (toolsMenuRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[role="dialog"], dialog[open]')) return;
      if (toolsMenuRef.current?.contains(document.activeElement)) {
        toolsMenuButtonRef.current?.focus({ preventScroll: true });
      }
      setToolsMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [toolsMenuOpen]);

  const navigateRelative = useCallback(
    (delta: number) => {
      const entries = index?.entries ?? [];
      if (entries.length === 0) return;
      const currentOid = route.oid ?? selectedOid;
      const currentIndex = currentOid
        ? entries.findIndex((entry) => entry.oid === currentOid)
        : -1;
      const nextIndex =
        currentIndex < 0
          ? 0
          : Math.max(0, Math.min(entries.length - 1, currentIndex + delta));
      const nextOid = entries[nextIndex]?.oid;
      if (nextOid && nextOid !== currentOid) {
        navigateToCase(nextOid);
      }
    },
    [index, route.oid, selectedOid],
  );

  const recoverToSky = () => {
    // Clear per-object investigation state so the crashed view's selections
    // cannot re-trigger the same render error after recovery.
    const store = useInvestigationStore.getState();
    store.clearPointSelection();
    store.setSelectedTimeRange(null);
    store.setActiveComparator(null);
    store.setHighlightedEvidenceKey(null);
    store.setFocusedPanelKey(null);
    navigateToQueue();
  };

  function switchTheme() {
    const next = toggleTheme();
    setAnnouncement(next === "light" ? "Light theme enabled." : "Dark theme enabled.");
  }

  const button = "argus-focus-visible min-h-11 border border-workstation-line px-2 text-sm text-white hover:border-workstation-accent";
  const headerTools = (
    <div aria-label="Workstation tools" className="argus-workstation-tools flex items-center gap-2" ref={toolsMenuRef} role="group">
      <button
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        aria-label="Search"
        className="argus-focus-visible flex min-h-11 min-w-11 items-center justify-center text-workstation-muted hover:text-workstation-text argus-header-search"
        onClick={() => setOverlay("palette")}
        title="Search (Ctrl/Cmd+K)"
        type="button"
      >
        <svg aria-hidden="true" className="h-5 w-5" fill="none" focusable="false" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
          <circle cx="10.8" cy="10.8" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
      </button>
      <button
        aria-controls={toolsMenuId}
        aria-expanded={toolsMenuOpen}
        aria-label="Workstation menu"
        className={button + " min-w-11"}
        onClick={() => {
          if (!toolsMenuOpen) {
            const bounds = toolsMenuButtonRef.current?.getBoundingClientRect();
            if (bounds) {
              setToolsMenuAlignment(
                bounds.left + bounds.width / 2 < window.innerWidth / 2 ? "left" : "right",
              );
            }
          }
          setToolsMenuOpen((open) => !open);
        }}
        ref={toolsMenuButtonRef}
        title="Workstation menu"
        type="button"
      >
        <svg aria-hidden="true" className="h-5 w-5" fill="none" focusable="false" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      {toolsMenuOpen ? (
        <div
          aria-label="Workstation menu actions"
          className={`absolute ${toolsMenuAlignment === "left" ? "left-0" : "right-0"} top-full z-30 mt-2 flex min-w-48 max-w-[calc(100vw-2rem)] flex-col gap-1 border border-workstation-line bg-workstation-panel p-2 shadow-lg`}
          id={toolsMenuId}
          role="group"
        >
          <button
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            aria-label="Search"
            className={button + " argus-header-mobile-search w-full text-left"}
            onClick={() => setOverlay("palette")}
            type="button"
          >
            Search
          </button>
          <button aria-haspopup="dialog" aria-keyshortcuts="Shift+/" aria-label="Keyboard shortcuts" className={button + " w-full text-left"} onClick={() => setOverlay("shortcuts")} type="button">
            Keyboard shortcuts
          </button>
          <button aria-pressed={theme === "light"} className={button + " aria-pressed:border-workstation-accent aria-pressed:bg-workstation-accent/15 w-full text-left"} onClick={switchTheme} type="button">
            Light theme
          </button>
        </div>
      ) : null}
    </div>
  );
  const run = (action: () => void) => () => { setOverlay(null); action(); };
  const activeOid = route.oid ?? selectedOid;
  const activeDetail = activeOid ? caseDetails[activeOid] : undefined;
  const activeEntry = index?.entries.find(({ oid }) => oid === activeOid);
  const sourcesAvailable = !classroom || Boolean(activeDetail && activeOid && mostRecentNote(activeOid, caseVersionDate({
    generated_at: activeDetail.generated_at ?? activeEntry?.generated_at,
    source_date: activeDetail.source_date ?? activeEntry?.source_date,
  }) ?? null));
  const actions: PaletteAction[] = [
    { label: "Go to Queue", shortcut: route.mode === "case" ? "Esc" : undefined, run: run(navigateToQueue) },
    { label: "Open Shortcuts", shortcut: "?", run: () => setOverlay("shortcuts") },
    { label: "Toggle Light/Dark Theme", run: run(switchTheme) },
    { label: "Toggle Classroom Mode", run: run(toggleClassroom) },
  ];
  if (route.mode === "case" && activeDetail) {
    actions.push(
      { label: "Switch to Chart", run: run(() => changeCaseView("chart")) },
      { label: "Switch to Table", run: run(() => changeCaseView("table")) },
    );
    if (sourcesAvailable) actions.push({ label: "Switch to Sources", run: run(() => changeCaseView("sources")) });
  }

  return (
    <>
    <p aria-live="polite" className="sr-only">{announcement}</p>
    <ErrorBoundary
      fallback={(reset) => (
        <RouteErrorFallback
          onBackToSky={() => {
            recoverToSky();
            reset();
          }}
        />
      )}
      resetKey={`${route.mode}:${route.oid ?? ""}`}
    >
      {route.mode === "queue" ? (
        <SkyMain
          classroom={classroom}
          caseDetails={caseDetails}
          error={error}
          headerTools={headerTools}
          index={index}
          isLoading={isLoading}
          followed={followed}
          onOpenCase={navigateToCase}
          onRetry={retryIndex}
          onToggleClassroom={toggleClassroom}
        />
      ) : (
        <Suspense fallback={<CaseLoadingState />}>
          <StoryRoute
            caseDetails={caseDetails}
            classroom={classroom}
            followed={followed}
            headerTools={headerTools}
            index={index}
            indexError={error}
            indexLoading={isLoading}
            oid={route.oid ?? selectedOid}
            onBackToSky={navigateToQueue}
            onChangeView={changeCaseView}
            onNavigateRelative={navigateRelative}
            onOpenCase={navigateToCase}
            onRetryCase={retryCase}
            onRetryIndex={retryIndex}
            onToggleClassroom={toggleClassroom}
            onToggleFollowed={toggleFollowed}
            requestedVersion={route.version}
            requestedView={route.view}
          />
        </Suspense>
      )}
    </ErrorBoundary>
    {overlay === "palette" && (
      <CommandPalette
        actions={actions}
        classroom={classroom}
        details={caseDetails}
        entries={index?.entries ?? []}
        onClose={() => setOverlay(null)}
        onOpenCase={(oid) => {
          setOverlay(null);
          navigateToCase(oid);
          setAnnouncement(`Opened case ${oid}.`);
        }}
      />
    )}
    {overlay === "shortcuts" && <ShortcutSheet onClose={() => setOverlay(null)} />}
    </>
  );
}
