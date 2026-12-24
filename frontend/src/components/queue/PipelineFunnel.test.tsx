import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CasefileIndex } from "../../types/casefile";
import { formatPipelineRun, PipelineFunnel } from "./PipelineFunnel";

describe("Pipeline Funnel", () => {
  it("renders all labels, counts, and a UTC timestamp", () => {
    const index: CasefileIndex = {
      index_version: "1.2", generated_at: "", case_count: 0, sort_order: "", entries: [],
      last_successful_run: "2026-12-01T01:00:00-05:00",
      pipeline_funnel: { alerts_seen: null, objects_examined: 0, cases_built: 1234, cases_worth_a_look: 1 },
    };
    const html = renderToStaticMarkup(<PipelineFunnel index={index} />);
    for (const text of ["Alerts seen", "Objects examined", "Cases built", "Cases worth a look", "—",
      ">0</dd>", "1,234", "1 Dec 2026, 06:00 UTC"]) expect(html).toContain(text);
    expect(html).toContain("<time");
  });

  it("leaves absent and invalid timestamps unrecorded", () => {
    expect(formatPipelineRun("not a date")).toBeNull();
    expect(renderToStaticMarkup(<PipelineFunnel index={null} />)).toContain("Not yet recorded");
  });
});
