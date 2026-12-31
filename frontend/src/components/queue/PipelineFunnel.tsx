import type { CasefileIndex, PipelineFunnel as Funnel } from "../../types/casefile";

const STAGES: [keyof Omit<Funnel, "source_survey">, string][] = [
  ["alerts_seen", "Alerts seen"],
  ["objects_examined", "Objects examined"],
  ["cases_built", "Cases built"],
  ["cases_worth_a_look", "Cases worth a look"],
];

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

export function formatPipelineRun(value?: string | null) {
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? `${dateFormatter.format(parsed)} UTC` : null;
}

export function PipelineFunnel({ index }: { index: CasefileIndex | null }) {
  const timestamp = index?.last_successful_run ?? undefined;
  const formatted = formatPipelineRun(timestamp);
  // Until a run is recorded there is nothing to count; a box of dashes only looks broken.
  if (!formatted) return null;
  return (
    <section aria-label="Pipeline Funnel" className="mb-2 border border-workstation-line p-3 text-white">
      <h2 className="font-semibold">Pipeline Funnel</h2>
      {index?.sample_data ? <p className="text-xs text-workstation-muted">Sample case files</p> : null}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
        {STAGES.map(([key, label]) => (
          <div key={key}>
            <dt className="text-xs text-workstation-muted">{label}</dt>
            <dd className="font-mono font-semibold">{index?.pipeline_funnel?.[key]?.toLocaleString("en-US") ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-workstation-muted">
        Last successful run: {formatted ? <time dateTime={timestamp}>{formatted}</time> : "Not yet recorded"}
      </p>
    </section>
  );
}
