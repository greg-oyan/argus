import { useState } from "react";
import {
  buildAtomFeedXml, buildBibtexCitation, buildCslJsonCitation, buildLightCurveCsv, buildPermalink, buildReviewPacket,
  caseVersionDate, REVIEW_PACKET_NOTICE, type CaseView,
} from "../../lib/caseExports";
import { downloadJson, downloadText } from "../../lib/localCaseData";
import type { CaseFileDetail } from "../../types/casefile";

const button = "argus-focus-visible border border-workstation-line px-3 py-2 text-sm text-white hover:border-workstation-accent disabled:opacity-50";

export function CaseExports({
  casefile, followed, onFollow, studentNote, requestedVersion, view, getChartPng,
}: {
  casefile: CaseFileDetail;
  followed: boolean;
  onFollow: () => boolean;
  studentNote?: string;
  requestedVersion: string | null;
  view: CaseView;
  getChartPng: () => string | undefined;
}) {
  const [status, setStatus] = useState("");
  const [copyValue, setCopyValue] = useState("");
  const date = caseVersionDate(casefile);
  const { oid } = casefile;
  const csl = () => JSON.stringify(buildCslJsonCitation(casefile), null, 2) + "\n";

  async function copy(label: string, value: string) {
    setCopyValue("");
    try {
      await navigator.clipboard.writeText(value);
      setStatus(`${label} copied.`);
    } catch {
      setCopyValue(value);
      setStatus(`${label} could not be copied automatically. Copy it from the text field below.`);
    }
  }

  function copyLink(version?: string) {
    const target = new URL(buildPermalink(oid, version ?? requestedVersion ?? undefined, view), window.location.href);
    target.search = "";
    void copy(version ? "Dated permalink" : "Permalink", target.href);
  }

  function downloadCsv() {
    const points = casefile.light_curve_points ?? [];
    if (!points.length) {
      setStatus("No light-curve observations are available to download.");
      return;
    }
    downloadText(`${oid}.lightcurve.csv`, buildLightCurveCsv(points), "text/csv;charset=utf-8");
    setStatus("Light-curve CSV downloaded.");
  }

  function downloadPng() {
    try {
      const url = getChartPng();
      if (url?.startsWith("data:image/png;")) {
        const link = document.createElement("a");
        link.href = url;
        link.download = `${oid}.lightcurve.png`;
        link.click();
        setStatus("Light-curve PNG downloaded.");
        return;
      }
    } catch {
      // The chart may not be initialized or exportable in this browser.
    }
    setStatus("Chart PNG is unavailable. Try again when the light-curve chart is ready.");
  }

  return (
    <section aria-label="Case links and exports" className="px-4 pb-8 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex flex-wrap items-start gap-2">
          <button aria-pressed={followed} className={button} onClick={() => {
            setStatus(onFollow() ? (followed ? "Object unfollowed." : "Object followed.") : "Following could not be saved in this browser.");
          }} type="button">{followed ? "Following" : "Follow"}</button>
          <details className="min-w-0 flex-1 border border-workstation-line px-3 py-2 open:pb-3">
          <summary className="argus-focus-visible cursor-pointer text-sm text-white">Share, download or cite</summary>
          <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
          <button className={button} onClick={() => copyLink()} type="button">Copy Permalink</button>
          <button className={button} disabled={!date} onClick={() => copyLink(date)} type="button">Copy Dated Permalink</button>
          <button className={button} onClick={downloadCsv} type="button">Download CSV</button>
          {view === "chart" && <button className={button} onClick={downloadPng} type="button">Download PNG</button>}
          <button className={button} disabled={!date} onClick={() => downloadText(`${oid}.atom.xml`, buildAtomFeedXml(casefile), "application/atom+xml")} type="button">Download Atom Feed (.xml)</button>
        </div>
        <details className="border border-workstation-line p-3">
          <summary className="argus-focus-visible cursor-pointer text-sm font-semibold text-white">Cite Case</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={button} onClick={() => void copy("BibTeX", buildBibtexCitation(casefile))} type="button">Copy BibTeX</button>
            <button className={button} onClick={() => downloadText(`${oid}.bib`, buildBibtexCitation(casefile), "application/x-bibtex")} type="button">Download BibTeX</button>
            <button className={button} onClick={() => void copy("CSL-JSON", csl())} type="button">Copy CSL-JSON</button>
            <button className={button} onClick={() => downloadText(`${oid}.csl.json`, csl(), "application/json")} type="button">Download CSL-JSON</button>
          </div>
        </details>
        <button className={button} onClick={() => downloadJson(`${oid}.review.json`, buildReviewPacket(casefile, studentNote))} type="button">Prepare Review Packet (local only)</button>
        <p className="text-sm text-workstation-muted">{REVIEW_PACKET_NOTICE}</p>
          </div>
          </details>
        </div>
        <p className="text-sm text-workstation-text" role="status">{status}</p>
        {copyValue ? <textarea aria-label="Text to copy" className="w-full border border-workstation-line bg-workstation-panel p-2" onFocus={(event) => event.currentTarget.select()} readOnly value={copyValue} /> : null}
      </div>
    </section>
  );
}
