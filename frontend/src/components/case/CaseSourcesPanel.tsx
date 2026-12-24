import type { CaseFileDetail } from "../../types/casefile";

const labels: Record<string, string> = {
  broker: "Broker",
  survey: "Survey",
  source: "Reported by",
  class: "Reported label",
  name: "Reported match",
  separation_arcsec: "Separation (arcsec)",
  raw_type_label: "Reported type label",
  catalog_object_type: "Reported catalog object type",
};

function fields(value: object | null | undefined): [string, unknown][] {
  return value ? Object.entries(value).filter(([, field]) => field != null && field !== "") : [];
}

function Metadata({ rows }: { rows: [string, unknown][] }) {
  return (
    <dl className="mt-2 text-sm">
      {rows.map(([label, value]) => (
        <div className="grid gap-x-4 gap-y-1 border-t border-workstation-line py-2 sm:grid-cols-[minmax(10rem,1fr)_2fr]" key={label}>
          <dt className="break-words text-workstation-muted">{labels[label] ?? label}</dt>
          <dd className="min-w-0 break-words text-workstation-text">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CaseSourcesPanel({ casefile }: { casefile: CaseFileDetail }) {
  const context = casefile.cross_survey_context;
  const provenance = [
    ...fields({
      "Source survey": casefile.source_survey,
      "Source date": casefile.source_date,
      "Available data sources": casefile.available_data_sources?.join(", "),
    }),
    ...fields(casefile.source_provenance),
  ];
  const catalogs = context?.sources ?? [];
  const classification = fields(casefile.classification_metadata);
  const legacyClassification = fields(casefile.classification);
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-white">Sources and provenance</h2>
      <p className="text-sm text-workstation-text">Broker and catalog entries are external reported metadata, not Argus conclusions.</p>
      <div>
        <h3 className="font-semibold text-white">Survey and provenance</h3>
        {provenance.length ? <Metadata rows={provenance} /> : <p className="mt-2 text-sm text-workstation-muted">No survey or provenance fields are recorded.</p>}
      </div>
      <div>
        <h3 className="font-semibold text-white">Reported broker or catalog labels</h3>
        {classification.length > 0 && <Metadata rows={classification} />}
        {legacyClassification.length > 0 && <Metadata rows={legacyClassification} />}
        {classification.length === 0 && legacyClassification.length === 0 && <p className="mt-2 text-sm text-workstation-muted">No broker or catalog labels are recorded.</p>}
      </div>
      <div>
        <h3 className="font-semibold text-white">Cross-survey catalog context</h3>
        {context ? (
          <>
            <Metadata rows={fields({
              "Lookup status": context.status,
              "Search radius (arcsec)": context.search_radius_arcsec,
              "Search coordinates": context.coordinates,
            })} />
            {context.interpretation && <p className="mt-2 text-sm text-workstation-text">{context.interpretation}</p>}
            {context.caveat && <p className="mt-2 text-sm text-workstation-muted">{context.caveat}</p>}
            {catalogs.map(({ catalog, nearest_match, ...source }, index) => (
              <div className="mt-4" key={index}>
                <h4 className="break-words font-semibold text-white">{catalog ?? "Catalog name not recorded"}</h4>
                <Metadata rows={[...fields(source), ...fields(nearest_match)]} />
              </div>
            ))}
          </>
        ) : <p className="mt-2 text-sm text-workstation-muted">No cross-survey catalog context is recorded.</p>}
      </div>
    </div>
  );
}
