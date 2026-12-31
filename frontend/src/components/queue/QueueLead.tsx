import { useId } from "react";
import { buildPermalink, caseVersionDate } from "../../lib/caseExports";
import { leadHeadline } from "../../lib/queueLead";
import type { CaseFileDetail, CasefileIndexEntry } from "../../types/casefile";

export function QueueLead({
  entry, detail, sample, classroom, docked = true,
}: {
  entry: CasefileIndexEntry;
  detail?: CaseFileDetail | null;
  sample: boolean;
  classroom: boolean;
  /** Sits in the corner of the sky; false when the sky could not load. */
  docked?: boolean;
}) {
  const heading = useId();
  const headline = leadHeadline({
    sample,
    caseDate: entry.source_date || caseVersionDate(detail ?? entry) || caseVersionDate(entry),
    now: new Date(),
  });
  const range = detail?.anomaly_assessment?.input_summary?.max_observed_mag_range
    ?? entry.anomaly_assessment?.input_summary?.max_observed_mag_range
    ?? (entry.anomaly_assessment?.drivers ?? [])
      .map((driver) => /per-band magnitude range.*?\(([\d.]+) mag\)/.exec(driver))
      .find(Boolean)?.[1];
  const span = entry.time_span_days ?? detail?.time_span_days;
  const count = entry.detection_count ?? detail?.detection_count;
  const filters = entry.filters_observed ?? detail?.filters_observed ?? [];
  const rangeValue = range == null ? NaN : Number(range);
  const rangeText = Number.isFinite(rangeValue) ? `${rangeValue.toFixed(2)} magnitudes` : null;
  const spanText = span != null && Number.isFinite(span)
    ? `${span >= 1 ? Math.round(span) : span.toFixed(2)} days`
    : null;
  const chi2 = detail?.model_comparisons?.find(({ model_type }) => model_type === "gaussian_bump")
    ?.fit_metrics?.reduced_chi2;
  const elevatedResiduals = (typeof chi2 === "number" && chi2 >= 2)
    || entry.anomaly_assessment?.drivers?.some((driver) =>
      /Gaussian bump (residual scale is high|fit leaves elevated residual structure)/.test(driver));
  const catalog = detail?.classification_metadata ?? entry.classification_metadata;
  const observation = rangeText
    ? `Its measured brightness varied by up to ${rangeText} within one color band${spanText ? `, with ${spanText} of observations across all bands` : ""}.`
    : spanText
      ? `The available observations track its brightness over ${spanText}.`
      : "The case collects the available measurements of its brightness.";
  const comparison = elevatedResiduals
    ? "A single smooth bump leaves differences worth checking against the measurements."
    : catalog?.class
      ? "An external catalog lists a label, which is context rather than an Argus conclusion."
      : count
        ? `It was detected ${count} ${count === 1 ? "time" : "times"} in the available data.`
        : "The available record is too limited to describe a pattern.";

  return (
    <section
      aria-labelledby={heading}
      className={`argus-queue-lead border border-workstation-line p-4 sm:p-6 ${docked ? "absolute inset-x-3 bottom-3 z-10 max-w-xl sm:inset-x-auto sm:bottom-6 sm:left-6" : ""}`}
    >
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-[.16em] text-workstation-accent">
          {sample ? "Sample case" : "Top of the review queue"} · {entry.oid}
        </p>
        <h1 id={heading} className="mt-2 text-xl font-semibold leading-tight text-white sm:text-3xl">
          {headline}
        </h1>
        <div className="mt-2 space-y-1 text-sm leading-relaxed text-workstation-text sm:text-base" data-testid="queue-lead-summary">
          <p>{observation}</p>
          <p className={classroom ? undefined : "hidden sm:block"}>{classroom ? "Open the case and write your own explanation before seeing Argus's summary." : comparison}</p>
        </div>
        <div className="mt-4 space-y-4">
            <dl className="hidden flex-wrap gap-x-7 gap-y-2 text-sm sm:flex">
              <div><dt className="text-workstation-muted">Detections</dt><dd className="text-white">{count ?? "Not recorded"}</dd></div>
              <div><dt className="text-workstation-muted">Time span</dt><dd className="text-white">{spanText ?? "Not recorded"}</dd></div>
              <div><dt className="text-workstation-muted">Color bands</dt><dd className="text-white">{filters.length ? filters.join(", ") : "Not recorded"}</dd></div>
            </dl>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a className="argus-focus-visible inline-flex min-h-[44px] items-center bg-workstation-accent px-4 py-2 font-semibold text-workstation-bg" href={buildPermalink(entry.oid)}>
            Inspect full case
          </a>
          <button className="argus-focus-visible min-h-[44px] text-sm text-workstation-text underline underline-offset-4 hover:text-white" onClick={() => document.getElementById("review-stream")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })} type="button">
            See the review queue ↓
          </button>
          </div>
        </div>
        <p className="mt-3 text-xs text-workstation-muted">
          {sample ? "Historical sample, not a report from last night." : "From the latest available review queue."}
          {entry.source_date ? ` Source batch: ${entry.source_date}.` : null}
        </p>
      </div>
    </section>
  );
}
