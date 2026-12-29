import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useInvestigationStore } from "../stores/investigationStore";
import type { CaseFileDetail, CaseFileDetailMap, CasefileIndex, CasefileIndexEntry } from "../types/casefile";
import { CutoutErrorFallback, ErrorBoundary } from "../components/ErrorBoundary";
import { CaseErrorState } from "../components/case/CaseErrorState";
import { CaseLoadingState } from "../components/case/CaseLoadingState";
import { EmptyIllustration, RouteState, stateButton } from "../components/RouteState";
import type { LightCurveHandle } from "../components/case/LightCurvePanel";
import { CaseDataTable } from "../components/case/CaseDataTable";
import { CaseExports } from "../components/case/CaseExports";
import { CaseSourcesPanel } from "../components/case/CaseSourcesPanel";
import { ClassroomReflection } from "../components/case/ClassroomReflection";
import { StoryExpertExpander, type ExpertTab } from "../components/story/StoryExpertExpander";
import { StorySkyCutout } from "../components/story/StorySkyCutout";
import {
  activeLinkedPoint,
  linkedLightCurvePoints,
  linkedResidualPoints,
  type LinkedLightCurvePoint,
  type LinkedResidualPoint,
} from "../lib/chartSeries";
import {
  nextChecksAnswer,
  plainHeadline,
  plainReviewLevel,
  whatIsThisAnswer,
  whyFlaggedAnswer,
} from "../lib/plainLanguage";
import { isPresenterMode } from "../lib/presenterMode";
import { useTourStore } from "../lib/tour";
import { CASE_VIEWS, caseVersionDate, type CaseView } from "../lib/caseExports";
import { mostRecentNote, type ClassroomNote } from "../lib/localCaseData";

const LightCurvePanel = lazy(() =>
  import("../components/case/LightCurvePanel").then((module) => ({ default: module.LightCurvePanel })),
);

const VIEW_LABELS: Record<CaseView, string> = { chart: "Chart", table: "Table", sources: "Sources" };

interface StoryRouteProps {
  index: CasefileIndex | null;
  indexError: string | null;
  indexLoading: boolean;
  headerTools: (mobileActions: ReactNode) => ReactNode;
  oid: string | null;
  caseDetails: CaseFileDetailMap;
  onBackToSky: () => void;
  onChangeView: (view: CaseView) => void;
  onNavigateRelative: (delta: number) => void;
  onOpenCase: (oid: string) => void;
  onRetryCase: (entry: CasefileIndexEntry) => void;
  onRetryIndex: () => void;
  classroom: boolean;
  followed: string[];
  onToggleClassroom: () => void;
  onToggleFollowed: (oid: string) => boolean;
  requestedVersion: string | null;
  requestedView?: CaseView;
}

function findEntry(
  index: CasefileIndex | null,
  oid: string | null,
): CasefileIndexEntry | undefined {
  if (!index || !oid) return undefined;
  return index.entries.find((entry) => entry.oid === oid);
}

function StoryFallback({ onBackToSky }: { onBackToSky: () => void }) {
  return (
    <RouteState>
      <EmptyIllustration />
      <p className="text-sm text-workstation-muted">No case is loaded yet.</p>
      <button className={stateButton} onClick={onBackToSky} type="button">Browse review queue</button>
    </RouteState>
  );
}

function StoryNav({
  oid,
  hasPrev,
  hasNext,
  headerTools,
  classroom,
  onToggleClassroom,
  onBackToSky,
  onPrev,
  onNext,
}: {
  oid?: string;
  hasPrev: boolean;
  hasNext: boolean;
  headerTools: (mobileActions: ReactNode) => ReactNode;
  classroom: boolean;
  onToggleClassroom: () => void;
  onBackToSky: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <header className="sticky top-0 z-20">
    <nav className="argus-story-nav flex flex-wrap items-center justify-between gap-2 border-b border-workstation-line bg-workstation-bg/95 px-4 py-3 backdrop-blur sm:px-6">
      <div className="argus-story-mobile-brand items-center">
        <span className="argus-header-wordmark inline-flex min-h-11 items-center font-mono text-sm font-semibold uppercase tracking-[0.28em] text-white">Argus</span>
      </div>
      <div className="argus-story-nav-actions flex flex-wrap items-center gap-2">
        <button
          className="argus-focus-visible border border-workstation-line bg-workstation-panel px-3 py-2 text-sm text-white hover:border-workstation-accent"
          onClick={onBackToSky}
          type="button"
        >
          ← Back to sky
        </button>
        <span className="argus-keyboard-hint hidden font-mono text-[0.62rem] uppercase tracking-[0.18em] text-workstation-muted sm:inline">
          Esc
        </span>
        <button aria-pressed={classroom} className="argus-focus-visible border border-workstation-line px-2 py-2 text-sm text-white aria-pressed:border-workstation-accent" onClick={onToggleClassroom} type="button">Classroom Mode</button>
      </div>
      <div className="argus-story-nav-case-controls flex items-center gap-2 font-mono text-xs text-workstation-muted">
        <span className="hidden sm:inline">{oid}</span>
        <button
          aria-label="Previous flagged object"
          className="argus-focus-visible border border-workstation-line bg-workstation-panel px-3 py-2 text-sm text-workstation-text hover:border-workstation-accent disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!hasPrev}
          onClick={onPrev}
          type="button"
        >
          ←
        </button>
        <button
          aria-label="Next flagged object"
          className="argus-focus-visible border border-workstation-line bg-workstation-panel px-3 py-2 text-sm text-workstation-text hover:border-workstation-accent disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!hasNext}
          onClick={onNext}
          type="button"
        >
          →
        </button>
      </div>
      {headerTools(
        <div className="argus-header-mobile-menu-items">
          <button className="argus-focus-visible argus-header-menu-action" onClick={onBackToSky} type="button">← Back to sky</button>
          <button aria-pressed={classroom} className="argus-focus-visible argus-header-menu-action aria-pressed:border-workstation-accent" onClick={onToggleClassroom} type="button">Classroom Mode</button>
          <button aria-label="Previous flagged object" className="argus-focus-visible argus-header-menu-action disabled:cursor-not-allowed disabled:opacity-40" disabled={!hasPrev} onClick={onPrev} type="button">Previous flagged object</button>
          <button aria-label="Next flagged object" className="argus-focus-visible argus-header-menu-action disabled:cursor-not-allowed disabled:opacity-40" disabled={!hasNext} onClick={onNext} type="button">Next flagged object</button>
        </div>,
      )}
    </nav>
    </header>
  );
}

function WhatAmILookingAtPopover() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block">
      <button
        aria-expanded={open}
        className="argus-focus-visible rounded-full border border-workstation-line/70 bg-workstation-panel/70 px-2 py-0.5 font-mono text-[0.68rem] uppercase tracking-[0.18em] text-workstation-muted hover:border-workstation-accent/70 hover:text-white"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        ⓘ What am I looking at?
      </button>
      {open ? (
        <div className="absolute left-0 top-9 z-30 max-w-sm border border-workstation-line bg-workstation-panel/95 p-4 text-xs leading-5 text-workstation-muted shadow-lg backdrop-blur sm:left-auto sm:right-0">
          <p>
            Argus is a review aid, not a detector. It pulls objects from public sky-survey
            data, runs simple comparison checks, and flags ones the simple checks don't
            explain — for human review.
          </p>
          <p className="mt-2">
            Everything below is evidence for why this one was flagged, organized so a
            person can decide whether it's worth a closer look.
          </p>
          <p className="mt-2">
            This is not a confirmed discovery or classification. It's a starting point.
          </p>
          <button
            className="argus-focus-visible mt-3 border border-workstation-line/70 px-2 py-1 font-mono text-[0.62rem] uppercase tracking-[0.18em] text-workstation-muted hover:border-workstation-accent/70 hover:text-white"
            onClick={() => setOpen(false)}
            type="button"
          >
            Close
          </button>
        </div>
      ) : null}
    </div>
  );
}

function StoryHeader({ entry, concealed, date }: { entry: CasefileIndexEntry; concealed: boolean; date?: string }) {
  const headline = plainHeadline(entry);
  const reviewLevel = plainReviewLevel(entry.review_priority);
  return (
    <header className="bg-workstation-bg px-4 pb-10 pt-12 sm:px-8 sm:pb-14 sm:pt-16">
      <div className="mx-auto max-w-3xl">
        <p className="font-mono text-xs uppercase tracking-[0.22em] text-workstation-accent">
          {entry.oid}
        </p>
        <p className="mt-3 inline-block border border-workstation-line px-2 py-1 text-sm text-workstation-text">
          Case version: {date ?? "Not recorded"}
        </p>
        <h1 className="mt-4 text-3xl font-semibold leading-tight text-white sm:text-4xl sm:leading-[1.15]">
          {concealed ? "Light curve and evidence" : headline}
        </h1>
        {!concealed ? <p className="mt-3 font-mono text-xs uppercase tracking-[0.18em] text-workstation-muted">
          {reviewLevel}
        </p> : null}
        <div className="mt-6">
          <WhatAmILookingAtPopover />
        </div>
      </div>
    </header>
  );
}

function ThreeQuestions({
  entry,
  detail,
}: {
  entry: CasefileIndexEntry;
  detail: CaseFileDetail | null | undefined;
}) {
  const reduceMotion = useReducedMotion();
  const whatIs = whatIsThisAnswer(entry, detail);
  const why = whyFlaggedAnswer(entry, detail);
  const next = nextChecksAnswer(entry, detail);

  const blocks: Array<{ title: string; body: ReactNode }> = [
    {
      title: "What is this?",
      body: <p>{whatIs}</p>,
    },
    {
      title: "Why was it flagged?",
      body: (
        <div>
          {why.reasons.length ? (
            <ul className="space-y-2">
              {why.reasons.map((reason) => (
                <li className="border-l border-workstation-line pl-3" key={reason}>
                  {reason}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              Argus did not record specific reasons for this object beyond placing it in
              the review queue.
            </p>
          )}
          {why.drivers.length ? (
            <div className="mt-4">
              <p className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-workstation-muted">
                Supporting numbers
              </p>
              <ul className="mt-2 space-y-2">
                {why.drivers.map((driver) => (
                  <li className="border-l border-workstation-line pl-3" key={driver}>
                    {driver}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mt-4 border-t border-workstation-line pt-3 text-xs leading-5 text-workstation-muted">
            {why.honestyLine}
          </p>
        </div>
      ),
    },
    {
      title: "What would an astronomer check next?",
      body: next.items.length ? (
        <ul className="space-y-2">
          {next.items.map((item) => (
            <li className="border-l border-workstation-line pl-3" key={item}>
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No specific next-check is recorded in this case file.
        </p>
      ),
    },
  ];

  return (
    <section className="bg-workstation-panel/40 px-4 py-14 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-3xl space-y-14 sm:space-y-16">
        {blocks.map((block, index) => (
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            key={block.title}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { delay: 0.05 + index * 0.06, duration: 0.28, ease: [0.16, 1, 0.3, 1] as const }
            }
          >
            <p className="font-mono text-3xl font-light leading-none text-workstation-accent sm:text-4xl">
              {String(index + 1).padStart(2, "0")}
            </p>
            <h2 className="mt-3 text-xl font-semibold text-white sm:text-2xl">
              {block.title}
            </h2>
            <div className="mt-5 text-[17px] leading-[1.7] text-white">{block.body}</div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function StoryHero({
  casefile,
  residuals,
  lightCurvePoints,
  activeLightCurvePoint,
  view,
  onChangeView,
  concealed,
  chartRef,
}: {
  casefile: CaseFileDetail;
  residuals: LinkedResidualPoint[];
  lightCurvePoints: LinkedLightCurvePoint[];
  activeLightCurvePoint: LinkedLightCurvePoint | null;
  view: CaseView;
  onChangeView: (view: CaseView) => void;
  concealed: boolean;
  chartRef: Ref<LightCurveHandle>;
}) {
  const id = useId();
  const views: readonly CaseView[] = concealed ? CASE_VIEWS.filter((item) => item !== "sources") : CASE_VIEWS;
  const reduceMotion = useReducedMotion();
  const tourStep = useTourStore((state) => state.step);
  const setTourStep = useTourStore((state) => state.setStep);
  const presenter = isPresenterMode();
  const showTourStep3 = !presenter && tourStep === "3";
  return (
    <div className="relative mx-auto max-w-4xl px-4 pb-14 pt-10 sm:px-8 sm:pb-20 sm:pt-14">
      <div
        aria-label="Case evidence views"
        className="mb-3 inline-flex border border-workstation-line bg-workstation-panel"
        data-argus-skip-keynav
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          const index = views.indexOf(view);
          const next = event.key === "ArrowLeft" ? (index + views.length - 1) % views.length
            : event.key === "ArrowRight" ? (index + 1) % views.length
              : event.key === "Home" ? 0 : event.key === "End" ? views.length - 1 : -1;
          if (next < 0) return;
          event.preventDefault();
          const nextView = views[next];
          onChangeView(nextView);
          document.getElementById(`${id}-tab-${nextView}`)?.focus();
        }}
        role="tablist"
      >
        {views.map((item) => (
          <button
            aria-controls={`${id}-panel-${item}`}
            aria-selected={view === item}
            className="argus-focus-visible min-h-[44px] min-w-[44px] border-r border-workstation-line px-4 text-sm font-semibold text-workstation-text last:border-r-0 hover:text-white aria-selected:bg-workstation-accent/20 aria-selected:text-white"
            id={`${id}-tab-${item}`}
            key={item}
            onClick={() => onChangeView(item)}
            role="tab"
            tabIndex={view === item ? 0 : -1}
            type="button"
          >{VIEW_LABELS[item]}</button>
        ))}
      </div>
      {views.map((item) => (
        <div
          aria-labelledby={`${id}-tab-${item}`}
          className={item === "chart" ? undefined : "argus-panel"}
          hidden={view !== item}
          id={`${id}-panel-${item}`}
          key={item}
          role="tabpanel"
          tabIndex={0}
        >
          {view === item && (
            item === "chart" ? (
              <Suspense fallback={<p className="argus-missing-state min-h-[420px]" role="status">Loading light curve…</p>}>
                <LightCurvePanel
                  activePoint={activeLightCurvePoint}
                  hasResidualField={residuals.length > 0}
                  oid={casefile.oid}
                  points={lightCurvePoints}
                  ref={chartRef}
                  storyMode
                />
              </Suspense>
            ) : item === "table" ? (
              <CaseDataTable observations={casefile.light_curve_points ?? []} />
            ) : <CaseSourcesPanel casefile={casefile} />
          )}
        </div>
      ))}
      {showTourStep3 && view === "chart" ? (
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          aria-label="Step 3 of 3"
          className="pointer-events-auto absolute left-4 right-4 top-32 z-30 mx-auto max-w-xs border border-workstation-accent/70 bg-workstation-panel/95 p-5 shadow-lg backdrop-blur sm:left-12 sm:right-auto"
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, transition: { duration: 0.2 } }}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          role="dialog"
          transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-workstation-muted">
            3 of 3
          </p>
          <p className="mt-3 text-base leading-7 text-white">
            Press play to watch its brightness change over time — the pattern is why
            Argus flagged it.
          </p>
          <div className="mt-5 flex items-center justify-end">
            <button
              autoFocus
              className="argus-focus-visible border border-workstation-accent bg-workstation-accent/15 px-5 py-2 font-mono text-xs uppercase tracking-[0.22em] text-white hover:bg-workstation-accent/25"
              onClick={() => setTourStep("done")}
              type="button"
            >
              Got it
            </button>
          </div>
        </motion.div>
      ) : null}
    </div>
  );
}

export function StoryRoute({
  index,
  indexError,
  indexLoading,
  headerTools,
  oid,
  caseDetails,
  onBackToSky,
  onChangeView,
  onNavigateRelative,
  onOpenCase,
  onRetryCase,
  onRetryIndex,
  classroom,
  followed,
  onToggleClassroom,
  onToggleFollowed,
  requestedVersion,
  requestedView,
}: StoryRouteProps) {
  const [activeExpertTab, setActiveExpertTab] = useState<ExpertTab | null>(null);
  const [savedNote, setSavedNote] = useState<ClassroomNote>();
  const reduceMotion = useReducedMotion();
  const chartRef = useRef<LightCurveHandle>(null);
  const mainRef = useRef<HTMLElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const retryOid = useRef<string | null>(null);
  // The per-object subtree below is keyed on the oid, so the expander
  // remounts closed on navigation; keep the parent's mirror of its state in
  // sync or arrow-key navigation would stay disabled after leaving the queue
  // tab.
  useEffect(() => {
    setActiveExpertTab(null);
  }, [oid]);
  const tourStep = useTourStore((state) => state.step);
  const setTourStep = useTourStore((state) => state.setStep);
  // The sky arms the tour on first marker open; the story view advances it
  // to the visible step 3 once the case is loaded.
  useEffect(() => {
    if (tourStep === "armed" && !isPresenterMode()) {
      setTourStep("3");
    }
  }, [tourStep, setTourStep]);
  // Esc dismisses the tour from step 3; Enter "Got it"s.
  useEffect(() => {
    if (tourStep !== "3") return undefined;
    const handler = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if ((event.key === "Enter" && target.closest("button, a[href]")) || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          return;
        }
      }
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        setTourStep("done");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [tourStep, setTourStep]);
  const entry = findEntry(index, oid);
  const hoveredPointId = useInvestigationStore((state) => state.hoveredPointId);
  const selectedPointId = useInvestigationStore((state) => state.selectedPointId);
  const detail: CaseFileDetail | null | undefined = entry
    ? caseDetails[entry.oid]
    : undefined;
  useLayoutEffect(() => {
    if (retryOid.current === null) return;
    if (retryOid.current !== oid) {
      retryOid.current = null;
      return;
    }
    if (detail === undefined) return;
    retryOid.current = null;
    if (detail === null) retryRef.current?.focus();
    else mainRef.current?.focus();
  }, [caseDetails, detail, oid]);
  const residualPoints = useMemo(
    () => (entry ? linkedResidualPoints(entry.oid, detail) : []),
    [detail, entry],
  );
  const lightCurvePoints = useMemo(
    () => (entry ? linkedLightCurvePoints(entry.oid, detail) : []),
    [detail, entry],
  );
  const activeLightCurvePoint = useMemo(
    () =>
      activeLinkedPoint(lightCurvePoints, hoveredPointId, selectedPointId) as
        | LinkedLightCurvePoint
        | null,
    [hoveredPointId, lightCurvePoints, selectedPointId],
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (activeExpertTab === "queue") {
      return undefined;
    }
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable || target.closest("[data-argus-skip-keynav]")) {
          return;
        }
      }
      if (event.key === "ArrowLeft") {
        onNavigateRelative(-1);
      } else if (event.key === "ArrowRight") {
        onNavigateRelative(1);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeExpertTab, onNavigateRelative]);

  const entries = index?.entries ?? [];
  const currentIndex = entries.findIndex((item) => item.oid === entry?.oid);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < entries.length - 1;

  const nav = (
    <StoryNav
      classroom={classroom}
      hasNext={hasNext}
      hasPrev={hasPrev}
      headerTools={headerTools}
      oid={entry?.oid}
      onBackToSky={onBackToSky}
      onNext={() => onNavigateRelative(1)}
      onPrev={() => onNavigateRelative(-1)}
      onToggleClassroom={onToggleClassroom}
    />
  );

  if (!entry || !detail) {
    return (
      <div className="min-h-screen bg-workstation-bg">
        {nav}
        <main>
          {indexError ? <CaseErrorState message={indexError} onRetry={onRetryIndex} />
            : indexLoading || (entry && detail === undefined) ? <CaseLoadingState />
              : entry ? <CaseErrorState onRetry={() => {
                retryOid.current = entry.oid;
                onRetryCase(entry);
              }} retryRef={retryRef} />
                : <StoryFallback onBackToSky={onBackToSky} />}
        </main>
      </div>
    );
  }

  const casefile = {
    ...detail,
    generated_at: detail.generated_at ?? entry.generated_at,
    source_date: detail.source_date ?? entry.source_date,
  };
  const date = caseVersionDate(casefile);
  const caseVersion = date ?? null;
  const note = savedNote?.oid === entry.oid && savedNote.case_version === caseVersion
    ? savedNote
    : mostRecentNote(entry.oid, caseVersion);
  const concealed = classroom && !note;
  const view = requestedView === "sources" && concealed ? "chart" : requestedView ?? "chart";
  return (
    <motion.div
      animate={{ opacity: 1 }}
      className="min-h-screen bg-workstation-bg"
      data-testid="story-root"
      initial={reduceMotion ? false : { opacity: 0 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
    >
      <a
        className="sr-only z-50 bg-workstation-accent p-3 font-semibold text-workstation-bg focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        href="#case-content"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Skip to main content
      </a>
      {nav}
      {/*
        Keyed on the oid so navigating between objects remounts the whole
        per-object subtree (sky cutout, charts, question blocks, expert
        expander) instead of transitioning components in place. Aladin and
        playback state never survive an object change this way.
      */}
      <main className="scroll-mt-24" id="case-content" key={entry.oid} ref={mainRef} tabIndex={-1}>
        <StoryHeader concealed={concealed} date={date} entry={entry} />
        {requestedVersion && requestedVersion !== date ? (
          <p className="mx-auto max-w-3xl px-4 pb-4 text-workstation-text" role="status">The requested case version ({requestedVersion}) is not available. Showing the available case version.</p>
        ) : null}
        {!concealed ? (
          <CaseExports
            casefile={casefile}
            followed={followed.includes(entry.oid)}
            getChartPng={() => chartRef.current?.getPng()}
            onFollow={() => onToggleFollowed(entry.oid)}
            requestedVersion={requestedVersion}
            studentNote={classroom ? note?.explanation : undefined}
            view={view}
          />
        ) : null}
        <section className="bg-workstation-panel/40 px-4 pb-10 pt-10 sm:px-8 sm:pb-14 sm:pt-14">
          <div className="mx-auto max-w-4xl">
            {/* If only the cutout throws, the rest of the story (chart,
                questions) keeps working and the cutout shows its existing
                failure-state styling. */}
            <ErrorBoundary fallback={() => <CutoutErrorFallback />}>
              <StorySkyCutout detail={detail} />
            </ErrorBoundary>
            <p className="mt-3 text-sm leading-6 text-workstation-muted">
              The region of sky around this object.
            </p>
          </div>
        </section>
        <StoryHero
          activeLightCurvePoint={activeLightCurvePoint}
          casefile={casefile}
          chartRef={chartRef}
          concealed={concealed}
          lightCurvePoints={lightCurvePoints}
          onChangeView={onChangeView}
          residuals={residualPoints}
          view={view}
        />
        {classroom ? (
          <ClassroomReflection caseVersion={caseVersion} key={caseVersion ?? ""} note={note} oid={entry.oid} onSave={setSavedNote}>
            <ThreeQuestions detail={detail} entry={entry} />
          </ClassroomReflection>
        ) : <ThreeQuestions detail={detail} entry={entry} />}
        {!concealed ? <StoryExpertExpander
          caseDetails={caseDetails}
          detail={detail}
          entries={entries}
          entry={entry}
          onActiveTabChange={setActiveExpertTab}
          onBackToQueue={onBackToSky}
          onOpenCase={onOpenCase}
        /> : null}
      </main>
    </motion.div>
  );
}
