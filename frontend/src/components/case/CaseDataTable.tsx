import { observationFlags } from "../../lib/caseExports";
import type { LightCurvePoint } from "../../types/casefile";

export function CaseDataTable({ observations }: { observations: readonly LightCurvePoint[] }) {
  if (observations.length === 0) {
    return <p className="p-4 text-workstation-text" role="status">No light-curve observations are recorded in this case file.</p>;
  }

  return (
    <div
      aria-label="Light-curve observations table"
      className="argus-focus-visible max-w-full overflow-x-auto"
      data-argus-skip-keynav
      role="region"
      tabIndex={0}
    >
      <table className="w-full min-w-[36rem] text-left text-sm text-workstation-text">
        <caption className="px-4 py-3 text-left font-semibold text-white">Light-curve observations</caption>
        <thead className="bg-workstation-bg">
          <tr>
            {["MJD", "Band", "Magnitude", "Uncertainty", "Flags"].map((column) => (
              <th className="px-4 py-2" key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {observations.map((point, index) => (
            <tr className="border-t border-workstation-line" key={index}>
              <td className="whitespace-nowrap px-4 py-2 font-mono">{point.mjd}</td>
              <td className="px-4 py-2">{point.band ?? "—"}</td>
              <td className="px-4 py-2 font-mono">{point.mag ?? "—"}</td>
              <td className="px-4 py-2 font-mono">{point.magerr ?? "—"}</td>
              <td className="break-all px-4 py-2">{observationFlags(point) || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
