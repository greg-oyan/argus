# Argus

Created by [Greg Oyan](https://greg-oyan.github.io/) · [Citation](CITATION.cff)

[![Tests](https://github.com/greg-oyan/argus/actions/workflows/tests.yml/badge.svg)](https://github.com/greg-oyan/argus/actions/workflows/tests.yml)

**Live demo:** [greg-oyan.github.io/argus/workstation/](https://greg-oyan.github.io/argus/workstation/) · about: [greg-oyan.github.io/argus/](https://greg-oyan.github.io/argus/).

A small review aid that watches public sky-survey data for objects whose
brightness doesn't match the simple models astronomers usually try first — and
shows its work. Not a classifier; a case-file builder for human review.

**Status:** Phases 1 through 3K complete. The ingestion pipeline,
case-file generation, static exports, and the analyst workstation are
all live. Full phase-by-phase history is in
[`docs/PHASE_HISTORY.md`](docs/PHASE_HISTORY.md).

The product vision and the strategic decision behind Phase 2B live in
[`docs/ARGUS_VISION.md`](docs/ARGUS_VISION.md) and
[`docs/PHASE_2B_DECISION.md`](docs/PHASE_2B_DECISION.md).
Read them first if you're new to the repo.

## Public Demo Case Files

A curated public demo review queue is available at
[`examples/index.html`](examples/index.html), with the structured version at
[`examples/index.json`](examples/index.json). It summarizes multiple generated
case-file bundles and links to their reports, figures, and JSON artifacts.

The original canonical case remains available at
[`examples/ZTF18abujsbq/`](examples/ZTF18abujsbq/). It includes:

- [HTML report](examples/ZTF18abujsbq/ZTF18abujsbq.casefile.html)
- [Markdown report](examples/ZTF18abujsbq/ZTF18abujsbq.casefile.md)
- [light-curve figure](examples/ZTF18abujsbq/ZTF18abujsbq.lightcurve.png)
- [Gaussian residual figure](examples/ZTF18abujsbq/ZTF18abujsbq.residuals.png)
- [structured JSON](examples/ZTF18abujsbq/ZTF18abujsbq.casefile.json)

These are presentation/demo artifacts for the case-file workflow, not physical
classifications. The public examples are curated generated outputs, not raw
ALeRCE JSON, Parquet, tensors, or the full local `data/` directory. The index
is a case-file review index, not an anomaly-ranking model.

## Demo Page

The static demo landing page lives at [`docs/index.html`](docs/index.html).
GitHub Pages can serve it by setting the Pages source to the repository's
`docs/` folder. The page duplicates the small multi-object demo artifacts under
`docs/examples/` so the image and report links work with relative paths on
GitHub Pages and when opened directly from disk. The Pages-ready case-file
index lives at [`docs/examples/index.html`](docs/examples/index.html).

## 90-Second Tour

![Argus sky view — overlay sentence over an Aladin sky canvas](docs/media/social-preview.png)

1. Open [the workstation](https://greg-oyan.github.io/argus/workstation/).
   You arrive *inside* a full-screen sky view with flagged objects marked.
2. Click a marker. The view flies in and the object's story page opens.
3. Read the three plain-English questions: *what is this*, *why was it
   flagged*, *what would an astronomer check next*. Every word is derived
   from existing case-file JSON — Argus never invents claims.
4. Open the Expert view at the bottom for the full evidence panels
   (assessment, residuals, comparators, features, narrative, sky context),
   the priority-ordered queue table, and a short glossary.
5. If you'd rather read static reports, every case has portable HTML,
   Markdown, and JSON exports linked from the
   [public review queue](https://greg-oyan.github.io/argus/examples/index.html).

The workstation queue now starts with its top-priority case and key evidence.
Select **Inspect full case** to open it, scroll down to browse the sky and the
rest of the queue, or choose **Start tour** to launch the guided tour.

The queue's **Review stream** works without sky imagery. Use **Next** (`J`) and
**Prev** (`K`) to move through the filtered cases and **Open case file** to
inspect the evidence. Record **Follow up** (`1`), **Needs check** (`2`), or
**Routine** (`3`), or **Skip** (`S`). The position reflects the current filters;
the reviewed count covers the whole queue and excludes skipped cases. Status
and object-ID filters and decision history are saved in this browser only.
Use the history to jump to a case, undo the last decision, or clear the history.

In a case, **Follow** saves the object in this browser; the queue header can export
that list. Cases offer canonical and dated links, an Atom feed, BibTeX and CSL-JSON
citations, and a local JSON review packet. A dated link identifies a snapshot;
if that snapshot is no longer published, the workstation explicitly shows the
available version instead. Argus never submits review packets to reporting services.
Switch between the interactive **Chart**, the observation **Table**, and
**Sources**. Copy a permalink to share the active view; existing links without
a view open the Chart. Download point-level observations as CSV, or download
the current Chart as PNG. Sources displays only recorded external metadata,
not Argus conclusions.

Press **Ctrl/Cmd+K** or choose **Search** in either workstation header to find
an object or run a command. Use the arrow keys and Enter to select a result.
Press **?** or use the shortcuts button for a grouped keyboard reference.
Escape closes either dialog before returning from a case to the queue.
The theme button switches between light and dark; the workstation follows
your system preference until you choose a theme. That choice stays in this
browser. In classroom mode, Search finds objects by ID without revealing
their summaries or catalog metadata.
The curated example has a [static Atom feed](https://greg-oyan.github.io/argus/examples/ZTF18abujsbq/feed.xml).
Regenerate both checked-in copies offline with:

```sh
python -m scripts.export_case_atom examples/ZTF18abujsbq/ZTF18abujsbq.casefile.json docs/examples/ZTF18abujsbq/ZTF18abujsbq.casefile.json
```

Choose **Classroom Mode**, or open the workstation with `?mode=classroom`, to
inspect the light curve and write your own explanation before seeing Argus's
summary. Explanations and edits stay in the browser and can be exported as JSON
for the current case version. A newly dated case requires its own explanation.

Review priority orders the queue for inspection. The `anomaly_assessment` block
is evidence triage inside a case file. Neither is an object-identity claim.

## Analyst Workstation (Phase 3A)

The first frontend workstation scaffold lives under [`frontend/`](frontend/).
It is a separate React + Vite + TypeScript + Tailwind app with a Zustand
investigation store. The build writes static assets to `docs/workstation/` so
GitHub Pages can eventually serve it at `/workstation/`.

The workstation reads the existing public case-file index from
`docs/examples/index.json` in local Vite development and from
`../examples/index.json` after it is built under `docs/workstation/`. It does
not change the Python pipeline, recompute case-file evidence, or add new
science logic.

![Argus story view — one flagged object in plain English](docs/media/workstation-story.png)

Additional screenshots live under [`docs/media/`](docs/media/): the sky view
(`workstation-sky.png`), the story view (`workstation-story.png`), the Expert
view with evidence panels open (`workstation-expert.png`), and a 1280x640
social preview image (`social-preview.png`).

Phase 3A established the dark analyst shell, Queue Mode / Case Mode route
scaffold, shared investigation state, and static index loading. Phase 3B
replaces the list scaffold with visual Queue Mode glyph cards. The glyphs encode
review priority, behavior texture, residual structure, observed filters,
sparsity, and evidence status from existing case-file artifacts. This is a
review-priority visualization for inspection, not a detector result or
object-identity claim.

Phase 3C adds linked Case Mode light-curve and residual panels with Apache
ECharts. Hover and click state flows through the investigation store so an
observed light-curve point and its Gaussian residual point highlight together.
This makes model mismatch easier to inspect visually without adding science
logic or changing the Python pipeline.

Phase 3D turns Case Mode into a linked evidence canvas. Chart hover/select state
drives the PointInspector, ComparatorInspector, EvidenceNarrativePanel, and
selected-window readouts. Comparator focus emphasizes the relevant existing
case-file evidence, and the right column keeps next checks and uncertainty notes
visible without adding new inference.

Phase 3E adds Aladin Lite sky context to Case Mode and links the GitHub Pages
demo page to the built workstation. The sky panel centers external sky imagery
on the case-file coordinates, marks the object position, and keeps
catalog-context status and caveats visible. The workstation remains a static
GitHub Pages artifact; Aladin Lite imagery loads from external services at
browser runtime and does not affect the Python pipeline or offline tests.

Phase 3F polishes the workstation into a more coherent analyst surface. Queue
glyph selection, CaseHeader status chrome, chart focus, linked point guides,
evidence focus, and calm missing states now use a shared visual language. This
is an information-design pass only; it does not add model logic, data
generation, or new inference.

The public-demo workstation now also surfaces the deterministic
`anomaly_assessment` block from case-file JSON/index entries. Case Mode plots
stored observed light-curve points even when a Gaussian residual field is not
available; residual inspection remains limited to objects with stored residual
points.

Phase 3G adds a Sky Queue view that plots case files with usable coordinates on
Aladin Lite imagery while keeping missing positions explicit. Phase 3H adds a
reduced-motion-aware motion system for route transitions, queue reveals, and
initial chart cascades. Phase 3I adds detection playback, shared linked-zoom
controls, and a sky survey toggle for Case Mode. Phase 3J adds a skippable cold
open plus a first-visit reviewer hint and a clearer public demo reviewer path.
Phase 3K harmonizes score language, adds a Playwright smoke test for the static
workstation, documents a manually enriched golden-case workflow, and adds
presentation screenshots under `docs/media/`.

```bash
cd frontend
npm install
npm run test:run
npm run build
npm run e2e:smoke
```

The frontend checks are lightweight Vitest helper tests plus the TypeScript/Vite
production build. The Playwright smoke test serves the built `docs/` assets and
opens `/workstation/?nointro=1` to verify the queue-to-case path in Chromium.
These checks cover data/evidence-triage display helpers and chart series
fallbacks without requiring optional science packages.

Use Node.js 24 and run `npx playwright install chromium` from `frontend/` before
your first smoke run. The smoke suite opens a case from the workstation's
keyboard-accessible **Browse case files** list and checks both views with axe.

### Who it's for and what it can't do

Argus is for astronomers and other reviewers who want to inspect public
sky-survey evidence. The workstation reads the curated demo case files; it
does not monitor a live alert stream or determine object identities. Live sky
imagery requires a connection to an external service. If imagery fails, the
case-file list and evidence remain available as long as the Argus site loads.
The public queue links to HTML, Markdown, and JSON case-file exports. The
workstation has no accounts or saved user research; it only remembers view
preferences and tutorial progress for the browser session.

## Architecture

Argus is currently a case-file-first system. The near-term product is not a
black-box detector output; it is a readable, inspectable evidence package for one
astronomical object at a time.

Current pipeline:

1. **Ingestion** — pull recent ZTF objects and light curves from ALeRCE; write
   raw JSON first and flattened Parquet second.
2. **Preprocessing** — convert local light-curve data into deterministic tensors
   and manifests for later modeling, while keeping classifier metadata out of
   the model input.
3. **Case-file assembly** — build a per-object JSON document from local data
   that separates observed evidence, external metadata, candidate explanations,
   uncertainty, and recommended next checks.
4. **Phenomenological comparison** — run simple offline comparators such as the
   Gaussian bump and variability-texture checks to make model fit and model
   failure legible.
5. **Feature extraction** — compute standardized descriptive light-curve
   features for cross-object comparison without turning those features into
   classifications.
6. **Optional science/context probes** — lazily use optional dependencies such
   as `sncosmo` and `astroquery`/SIMBAD for template-family probing and catalog
   context. These are external evidence layers, not Argus classifications.
7. **Deterministic evidence triage** — compute a transparent case-file
   `anomaly_assessment` from existing counts, spans, bands, tensor-manifest
   diagnostics, feature status, comparator outputs, and context status. This is
   review support, not a detector verdict.
8. **Evidence synthesis** — assemble comparison summaries and an evidence
   narrative that explains what Argus can say, what it cannot say, and what
   should be checked next.
9. **Presentation exports** — write JSON, optional Markdown/HTML reports, and
   optional static figures so a case file can be inspected outside the codebase.

Future work:

- Add richer physical/template comparisons when required context is available.
- Add more catalog/context sources behind the same optional, non-blocking pattern.
- Add batch comparison across objects.
- Add an autoencoder or other anomaly-ranking model only after the case-file
  layer has clarified what signal is worth ranking.
- Continue refining the static analyst workstation once the case-file artifact
  contracts are stable.

## Why ALeRCE for ingestion

The raw ZTF Kafka stream is firehose-level and requires a running consumer. For
a batch novelty-detection project on a laptop, ALeRCE is the right abstraction:
free, no key, single `pip` install, returns full multi-band light curves per
object, and already attaches classifications and cross-matches we'll lean on
in later phases.

## Install

Python ≥3.10. Tested on 3.14.

```bash
python -m venv .venv
.venv/Scripts/activate           # PowerShell:  .\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
```

On Linux or macOS, activate with `source .venv/bin/activate` or run
`.venv/bin/python -m pip install -e ".[dev]"` and
`.venv/bin/python -m pytest -q` directly.

The `sncosmo` template-probe support and `astroquery` SIMBAD context lookup are
optional. Base Argus works without them. When `sncosmo` is absent, the
case-file probe records a non-fitted `dependency_unavailable` status when a fit
would otherwise be attempted. When `astroquery` is absent, explicitly
requested catalog checks use the standard-library SIMBAD TAP client.
Install the science extra to enable the optional science integrations:

```bash
pip install -e ".[science]"
```

On Windows with Python 3.14, optional science packages may require source-build
tooling if compatible wheels are unavailable. Python 3.10 or 3.11 may be the
smoother path for the full science extras.

For a manually context-enriched canonical demo run, see
[`docs/GOLDEN_CASE.md`](docs/GOLDEN_CASE.md). That workflow is optional and not
part of the base CI path.

## Run a pull

```bash
python -m scripts.ingest_daily --days 1                  # tiny dev pull
python -m scripts.ingest_daily --days 3                  # default
python -m scripts.ingest_daily --days 60 --max-objects 0 # larger pull, no cap
```

What you get on disk:

```
data/
├── raw/
│   └── YYYY-MM-DD/
│       ├── objects.json                 # ALeRCE object summaries (source of truth)
│       └── lightcurves/
│           └── ZTF<id>.json             # one full light curve per object
└── lightcurves/
    └── YYYY-MM-DD.parquet               # flattened: 1 row per detection
```

`data/` is gitignored — raw JSON is the canonical record, Parquet is a
convenience layer. You can rebuild the Parquet from raw without re-hitting the
API by calling `flatten_to_dataframe` + `write_parquet` directly.

### Survey-neutral case inputs

The existing local ZTF build path stays available. For new broker integrations,
`argus.sources` normalizes ALeRCE ZTF history and ALeRCE Rubin/LSST responses
into `SurveyLightCurve`, accepted by `build_casefile_from_survey`. It
retains string object IDs, actual passbands, and broker/survey provenance.
Rubin PSF difference flux is converted from nJy to an AB magnitude only for
usable positive flux; forced photometry and non-detections aren't fitted by the
current comparisons. The free Fink LSST REST adapter supports ID lookups;
recent-object selection requires a configured Fink alert tag and is not a
count of the full alert stream.

The local ZTF history archive retains only selected objects under ignored
`data/archive/ztf/`. See [provider terms and credit](docs/ztf-archive-terms.md).

## Build input tensors (Phase 2a)

```bash
python -m scripts.preprocess_tensors                    # uses most recent Parquet
python -m scripts.preprocess_tensors --date 2026-05-20  # specific date
```

This converts the flattened Parquet (detections only) plus the raw JSON
non-detections into the model-ready tensor described by the Phase 2 schema
decisions: a 200-day window right-aligned to each object's last detection,
binned at 1-day resolution, with one channel per filter for flux + error +
mask. Magnitudes are converted to flux at zeropoint 23.9 μJy; non-detections
become `flux=0` with noise derived from `diffmaglim/5`. Flux is asinh-stretched
(softening = 2.0 μJy) and per-filter median-subtracted using detection bins
only — upper-limit bins (flux=0, mask=1) are excluded from the median so they
don't bias it toward zero. Filters with zero detection bins fall back to
median = 0 and the manifest records the fallback.

Outputs land under `data/tensors/{date}.npz` (the tensor archive) and
`data/tensors/{date}.csv` (a human-readable manifest):

```
data/tensors/YYYY-MM-DD.npz
  X               (N, 200, 6) float32  — channels [g_flux, g_err, g_mask, r_flux, r_err, r_mask]
  oids            (N,)        str      — sorted, parallel to axis 0 of X
  median_g_asinh  (N,)        float32  — per-object asinh-space median (used for the subtraction)
  median_r_asinh  (N,)        float32
  window_end_mjd  (N,)        float32  — each window's right edge (= obj_lastmjd)
  channels        (6,)        str      — self-describing channel order
  meta_*                               — softening, window_days, bin_days, zp, σ, build date

data/tensors/YYYY-MM-DD.csv
  idx, oid, window_end_mjd,
  n_obs_g, n_obs_r, n_uplim_g, n_uplim_r,
  total_unmasked_bins, frac_bins_masked,
  median_g_asinh, median_r_asinh,
  median_g_raw_flux, median_r_raw_flux,
  median_g_fallback, median_r_fallback
```

Classification metadata is intentionally dropped at preprocessing. Any future
ranking or modeling layer must be classifier-blind. Metadata can be rejoined by
`oid` downstream for audit and case-file context.

Before writing, sanity checks fail loudly on: any NaN/inf in `X`, duplicate
oids, length mismatches across parallel arrays, or `mask=0` bins with nonzero
flux/err. Objects are sorted by `oid` before stacking, so the same Parquet
input produces a byte-identical tensor archive across runs.

## What's filtered, and what isn't

Quality cuts:

- `--min-detections 5` at query time (`ndet ≥ 5`)
- `rb ≥ 0.55` at flatten time (real-bogus score, per-detection)

We deliberately do **not** filter on ALeRCE's classification. Classifications
are the assumption Argus is built to stress-test — if we filter on them we
inherit their definition of normal, which would gut the project. The classifier
label, classifier name, and probability are carried as `obj_class` /
`obj_classifier` / `obj_probability` metadata columns instead.

## Reproducibility

The pipeline is deterministic given the broker's state:

- Every run writes raw API responses under `data/raw/{date}/` first.
- The Parquet table is a pure function of those JSON files.
- Tests run against captured fixtures in `tests/fixtures/` (12 real objects from
  the 2026-05-20 pull) and never touch the network.

```bash
python -m pytest -q
```

GitHub Actions runs the same offline test suite on pushes to `main` and pull
requests targeting `main` using Python 3.11 and `pip install -e ".[dev]"`.
CI also builds one fixture-backed sample case file without live network access,
then runs the frontend helper tests and production build from `frontend/` with
Node 20: `npm ci`, `npm run test:run`, and `npm run build`. A separate
workstation smoke job installs Playwright Chromium, serves the static `docs/`
output, and runs `npm run e2e:smoke`. The CI path does not install optional
`science` extras, so `sncosmo` and `astroquery` are not required for the default
reliability check. Networked integrations are either mocked in tests or require
explicit opt-in outside the base CI path.

A fresh clone can regenerate one local demo case without live network calls
from committed fixtures:

```bash
python -m scripts.build_sample_casefile
```

By default this writes a normal JSON/Markdown/HTML/PNG bundle under
`data/sample_casefiles/` and materializes temporary fixture-shaped inputs under
`data/sample_fixture_input/`. Both locations remain ignored local outputs.

## AI Coding Agent Instructions

Repo-specific instructions for AI coding agents live in [`AGENTS.md`](AGENTS.md)
and [`CLAUDE.md`](CLAUDE.md). They summarize Argus's case-file-first
architecture, cautious scientific language rules, dependency/network limits,
data boundaries, testing expectations, and commit/push workflow.

## Repository layout

```
docs/
├── ARGUS_VISION.md              # product vision; the governing standard
└── PHASE_2B_DECISION.md         # why case-file-first, detector-second
src/argus/
├── config.py                    # paths, quality cuts, tensor schema, transform params
├── ingest/
│   ├── alerce.py                # thin wrapper over the ALeRCE client
│   └── storage.py               # raw JSON + flattened Parquet writers
├── preprocess/
│   ├── photometry.py            # mag↔flux, upper-limit noise, asinh + error propagation
│   ├── grid.py                  # Event, windowing, binning, per-object tensorization
│   └── dataset.py               # file IO, stacking, manifest, sanity checks
├── features/
│   └── light_curve_features.py   # standardized descriptive features via light-curve
├── casefile/
│   ├── schema.py                # CaseFile + summaries + comparator dataclasses
│   ├── summarize.py             # pure: evidence, candidates, uncertainty, next checks
│   ├── figures.py               # optional static PNG figures for case files
│   ├── html.py                  # static browser-readable case-file reports
│   ├── markdown.py              # presentation-ready Markdown case-file export
│   └── build.py                 # orchestration: load local files → CaseFile → JSON
├── context/
│   └── cross_survey.py          # optional SIMBAD context via astroquery
└── compare/
    ├── simple_templates.py      # Gaussian-bump template + curve_fit
    ├── sncosmo_templates.py     # cautious sncosmo model-family probe
    ├── residuals.py             # fit-quality scalars + plain-English residual interpretation
    └── variability.py           # descriptive repeated/irregular variability metrics
scripts/
├── ingest_daily.py              # ingestion CLI
├── preprocess_tensors.py        # preprocessing CLI
├── build_casefile.py            # case-file CLI
└── build_sample_casefile.py     # one-case fixture workflow, no network
notebooks/
└── 02_explore_lightcurve.ipynb  # one-object Parquet-vs-raw comparison + Phase 2 schema decisions
tests/
├── fixtures/                    # 12 real objects, committed
├── test_storage.py
├── test_preprocess_photometry.py
├── test_preprocess_grid.py
├── test_preprocess_dataset.py
├── test_casefile.py
└── test_compare.py
```

## Build a case file (Phase 2B)

A *case file* is Argus's primary output: a per-object JSON document that
separates observed evidence, candidate explanations, uncertainty, and
recommended next checks. It is the bridge between the data engine (Phases
1 and 2a) and the future visual interface — the same JSON will drive both
human reading and any later UI layer.

```bash
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq --write-markdown
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq --write-html
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq --write-figures
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq --write-markdown --write-figures --write-html
python -m scripts.build_casefile --date 2026-05-20 --object-id ZTF18abujsbq --write-markdown --write-figures --write-html
python -m scripts.build_casefile --date 2026-05-20 --object-id ZTF18abujsbq --out data/casefiles/ZTF18abujsbq.casefile.json --write-markdown --write-html
```

The recommended local MVP command is:

```bash
python -m scripts.build_casefile --date 2026-05-20 --object-id ZTF18abujsbq --write-markdown --write-figures --write-html
```

That command builds the JSON case file plus readable Markdown, static HTML, and
available PNG figures from existing local data.

Default case-file builds stay offline. To opt in to the Phase 2H SIMBAD lookup,
install the optional science extra and pass the explicit flag:

```bash
pip install -e ".[science]"
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq --include-cross-survey-context
python -m scripts.build_casefile --date 2026-05-20 --oid ZTF18abujsbq --include-cross-survey-context --cross-survey-radius-arcsec 5
```

This reads only local data (`data/lightcurves/{date}.parquet`,
`data/raw/{date}/lightcurves/{oid}.json`, and the tensor manifest at
`data/tensors/{date}.csv` if present) and writes:

```
data/casefiles/{oid}.json
data/casefiles/{oid}.casefile.md  # only when --write-markdown is passed
data/casefiles/{oid}.casefile.html  # only when --write-html is passed
data/casefiles/{oid}.lightcurve.png  # only when --write-figures is passed
data/casefiles/{oid}.residuals.png   # only when point-level residual data exists
data/casefiles/index.json            # case-file review index
data/casefiles/index.html            # only when index HTML is requested
```

Top-level fields:

| field | content |
|---|---|
| `oid`, `source_date`, `generated_at` | identity and provenance |
| `coordinates` | RA/Dec from the per-object Parquet mean, when available |
| `available_data_sources` | which of `parquet_detections`, `raw_lightcurve_json`, `tensor_manifest` were actually used |
| `detection_count`, `non_detection_count`, `filters_observed` | quick photometric inventory |
| `first_mjd`, `last_mjd`, `time_span_days` | coverage |
| `classification_metadata` | any external (ALeRCE) label, kept as metadata only |
| `light_curve_summary` | per-filter detection/non-detection counts, magnitude range, longest detection gap, most recent detection |
| `evidence_notes` | plain-English facts read off the data |
| `candidate_explanations` | external labels and placeholder hypotheses, each with `mismatch_notes` saying "no fit performed" |
| `uncertainty_notes` | what has not been checked, such as optional catalog context, spectroscopy, forced photometry, or richer fitting |
| `recommended_next_checks` | concrete actions that would tighten the case |
| `comparison_summary` | Phase 2E synthesis of comparator outputs: headline, summary, caveat, and recommended next check |
| `feature_summary` | Phase 2F standardized descriptive features from the external `light-curve` package |
| `anomaly_assessment` | deterministic review-support assessment from observation counts, span, bands, tensor diagnostics, feature status, comparator outputs, and context status |
| `cross_survey_context` | Phase 2H optional SIMBAD catalog metadata; default status is `not_requested` |
| `evidence_narrative` | Phase 2I readable synthesis of comparator, feature, template-family, optional catalog-context, uncertainty, and next-check signals |

Phase 2B emits **no fitted explanations** in `candidate_explanations` — every
entry there is either an inherited external label or a `placeholder_unfitted`
hypothesis. The governing principle is in the vision doc: the case file shows
its work and does not claim things it hasn't checked.

## Comparators (Phase 2C/2D/2E/2G)

Case files now also carry a top-level `model_comparisons` list: local,
offline checks that were actually run against the data. Phase 2C added a
**Gaussian bump on a constant baseline**, fit in magnitude space to r-band
detections via `scipy.optimize.curve_fit`.

Phase 2D adds a second r-band comparator, `variability_texture`. It does not
fit a model. It computes descriptive metrics that help distinguish a light
curve with few smooth turns from one with repeated or irregular changes:
observed magnitude range, robust scatter, local extrema/sign changes after
simple smoothing, and whether the scatter is materially larger than the
reported photometric errors.

Phase 2E adds `comparison_summary`, a short top-level synthesis built from
the existing `model_comparisons` entries. It explains whether the Gaussian
bump fit was clean or poor, whether variability texture looks repeated or
irregular, what that combination suggests, what it does not prove, and the
next check to run. It does not recompute metrics or add new dependencies.

Phase 2G adds `sncosmo_template_probe`, a conservative adapter for attempting
external template-family comparisons with `sncosmo`. The adapter prepares ZTF
detections as AB-zeropoint fluxes, but it will not force a fit when required
context is missing. In the current local case files, absent redshift normally
produces `missing_required_context`; unavailable packages or offline template
data are recorded as non-fitted statuses instead of crashing the build.
`sncosmo` is provided through the optional `science` extra, so base installs do
not need it.

The same `python -m scripts.build_casefile --date … --oid …` command now
runs the comparators and embeds their results, then writes the summary.
Each entry under `model_comparisons` has:

| field | content |
|---|---|
| `name`, `model_type`, `filter_used` | identity, such as `Gaussian bump (r-band)` / `gaussian_bump`, `Variability texture (r-band)` / `variability_texture`, or `sncosmo template probe` / `sncosmo_template_probe` |
| `status` | comparator-specific status such as `fitted_baseline`, `computed`, `insufficient_data`, `missing_required_context`, `template_unavailable`, `fit_failed`, or `dependency_unavailable` |
| `parameters` | fitted Gaussian parameters when applicable; `null` for the computed variability summary |
| `fit_metrics` | Gaussian fit metrics, or descriptive variability metrics such as magnitude range, robust scatter, smoothed sign changes, and scatter-vs-error ratios |
| `residual_points` | point-level Gaussian residuals when the Gaussian comparator fit succeeds; each point records MJD, observed magnitude, model magnitude, residual magnitude, and usable magnitude error |
| `residual_summary` | plain-English notes about where the Gaussian fit fails, or the main variability texture metrics |
| `interpretation` | one templated sentence keyed off the metrics |
| `limitations` | always includes "phenomenological — not a physical model" |

What this is **not**: a physical light-curve model. A converged Gaussian-bump
fit, a repeated-change hint, or an attempted `sncosmo` template-family fit
does *not* imply any specific source class, physical cause, or special status.
The `limitations` list says so explicitly on every comparator output, and the
test suite asserts that interpretation strings never claim otherwise.

## Standardized Features (Phase 2F)

Case files also include `feature_summary`, an offline r-band feature block
computed from already-ingested detections using the external
[`light-curve`](https://pypi.org/project/light-curve/) package. Phase 2F keeps
the subset deliberately basic: amplitude, standard deviation, median, median
absolute deviation, inter-percentile range, and maximum slope.

These values strengthen the evidence layer by making objects easier to compare
with each other. They are descriptive summaries only; they do not identify an
object type or assert a final finding. If the dependency is unavailable,
`feature_summary.status` is `dependency_unavailable` and the case-file build
continues.

The feature block also records cadence diagnostics and quality notes. In
particular, `maximum_slope` can be dominated by very closely spaced adjacent
detections, so Argus flags cadence-sensitive slope values as sampling
diagnostics rather than robust physical rates.

## Evidence Triage Assessment (MVP)

Case files include a top-level `anomaly_assessment` block. It is a transparent
evidence triage summary built from existing local evidence: detection count,
time span, observed bands, magnitude ranges, tensor-manifest mask diagnostics
when present, standardized feature status, comparator outputs, template-probe
status, and cross-survey context status. Missing or unrequested catalog context
is treated as a limitation/caution, not as a positive evidence driver.

The assessment records `score`, `label`, `status`, `drivers`, `cautions`,
`input_summary`, and a caveat. Sparse or malformed inputs produce
`status: insufficient_data` instead of an exception. This block is designed to
summarize evidence inside a case file; it is not a detector verdict, object
identity, or physical interpretation.

Confidence depends on three core checks: standardized features, a fitted
Gaussian baseline, and computed variability texture. Two available checks
subtract one point and cap the score at 5 (medium); one or no available checks
cap it at 2 (low). All three are required for a high score.

## Cross-Survey Context (Phase 2H)

Case files include `cross_survey_context`, an optional external catalog-context
block. Default runs do not query the internet and record:

```json
{
  "status": "not_requested",
  "interpretation": "Cross-survey catalog context was not requested for this run.",
  "caveat": "No external catalog query was performed."
}
```

When `--include-cross-survey-context` is passed, Argus uses optional
`astroquery` or the standard-library TAP fallback to query SIMBAD around the
case-file coordinates. Matches and no-matches are cached for 30 days by
position and radius under `data/cache/catalog/`; failed lookups are not cached.
A nearby SIMBAD source is stored as external catalog
metadata only. It is not treated as an Argus classification, and a no-match or
failed query is recorded as a limitation rather than a conclusion.

## Evidence Narrative (Phase 2I)

Case files now include `evidence_narrative`, a top-level plain-English layer
that turns the separate evidence blocks into one readable case summary. It is
derived from existing fields such as `model_comparisons`, `comparison_summary`,
`feature_summary`, optional `cross_survey_context`, `uncertainty_notes`, and
`recommended_next_checks`; it does not rerun metrics or add new dependencies.

The narrative includes a headline, short summary, evidence sections, what Argus
can and cannot say, recommended next checks, and a caveat. If an evidence layer
is missing, unavailable, or not requested, the narrative records that limitation
instead of filling in assumptions. It remains descriptive only and does not
identify an object type or assert special status.

## Markdown Export (Phase 2J)

Case files can also be exported as presentation-ready Markdown with
`--write-markdown`. The Markdown report is written next to the JSON file as
`data/casefiles/{oid}.casefile.md` and renders the evidence narrative near the
top, followed by object metadata, light-curve summary, feature summary,
evidence triage assessment, comparison summary, model comparisons, cross-survey
context, uncertainty notes, and recommended next checks.

Markdown export does not recompute metrics, query external services, or change
the JSON case file. It is a readable rendering of the existing case-file
evidence only.

## Static Figures (Phase 2K/2O)

Case files can optionally write static PNG figures with `--write-figures`.
Phase 2K writes an observed light-curve plot as
`data/casefiles/{oid}.lightcurve.png`, using local flattened detections,
per-band markers, and magnitude error bars when usable errors are available.
The magnitude axis is inverted so brighter detections appear higher.

Phase 2O stores point-level residuals for fitted Gaussian-bump comparator
outputs and writes `data/casefiles/{oid}.residuals.png` when that data is
available. The residual figure shows where the simple bump model under- or
over-predicts the observed magnitudes, which helps inspect model mismatch.
If residual points are absent, residual plots are still skipped gracefully
rather than inferred.
When `--write-markdown` and `--write-figures` are used together, the Markdown
report includes image links only for generated files, avoiding broken links.

## Static HTML Export (Phase 2L)

Case files can also be exported as static, browser-readable HTML with
`--write-html`. The report is written as
`data/casefiles/{oid}.casefile.html` and can be opened directly from disk. It
uses inline CSS only: no JavaScript, external stylesheets, fonts, CDN assets,
web server, or network access.

The HTML report renders the same evidence layers as the JSON and Markdown
artifacts: evidence narrative, optional visual summary, object metadata,
light-curve summary, feature summary, evidence triage assessment, comparison
summary, model comparisons, cross-survey context, uncertainty notes, and
recommended next checks. When
`--write-figures` is used in the same run, the HTML links only to generated PNG
files, so skipped residual plots do not create broken image links.

## Case-File Index (Phase 2P)

Generated case files can be summarized into a static review index with:

```bash
python -m scripts.build_casefile_index --casefile-dir data/casefiles --write-html
```

This writes `data/casefiles/index.json` and, with `--write-html`,
`data/casefiles/index.html`. The index scans existing case-file JSON, extracts
evidence headlines, data counts, comparator statuses, feature/context statuses,
the deterministic `anomaly_assessment` evidence triage summary, the top recommended next check,
review-priority signals, and links to available artifacts. Paths in index JSON
use POSIX-style relative links so the public artifacts are stable across local
Windows and Linux/CI generation. The index does not recompute metrics, query
external services, or decide object identity.

The index's `review_priority` uses the case's `anomaly_assessment` score and
label, mapping an unknown label to low queue priority. Legacy cases without a
usable assessment get a conservative fallback that does not reward missing
context. Index JSON includes `last_successful_run` and a `pipeline_funnel`;
unknown upstream alert and object counts remain null. Entries are sorted by review-priority score
descending, then `oid` ascending for stable tiebreaks. This is a review aid for
human inspection, not a model result or object-identity claim.

### Nightly pipeline and publication

```bash
python -m scripts.run_nightly_pipeline --output-dir docs/examples --cache-dir data/cache/catalog --archive-dir data/archive/ztf --max-objects 10 --fallback-existing
```

The bounded batch uses the ALeRCE ZTF object endpoint by default; pass
`--survey lsst` for Rubin/LSST. `--days-back`, `--min-detections`, and
`--max-objects` control selection. New and refreshed cases request SIMBAD
context; failures and missing coordinates remain explicit case statuses.
Cases not refreshed retain their existing reports. Refreshed cases use a single
nested bundle; obsolete flat exports and stale bundle plots are removed. The funnel reports
unique objects examined and cases built in the latest successful batch,
not the size of the retained review queue. The object endpoint does not
expose a full alert-stream count, so Alerts seen displays “—”.
`--offline-only` and broker-failure fallback re-index existing files without
claiming a successful live run; same-day, unchanged live reruns retain the
previous publication timestamp.

The scheduled workflow runs at 06:00 UTC after it lands on the default
branch and is skipped unless opted in. A manual dispatch can build cases
without opting in, but caching and publication stay off. To opt in after review, set
`ARGUS_ENABLE_NIGHTLY_PUBLISH=true` in repository Actions variables and
select **GitHub Actions** as the source in Settings → Pages. The workflow
uses the default GitHub token, stores changed case artifacts on the
`argus-nightly-data` branch (never writes to the default branch), and deploys
the static `docs/` site via GitHub Pages. GitHub Actions and GitHub Pages
for this public repo require no paid service or extra secret. Alternatively,
run the same CLI locally and serve the resulting `docs/` on existing
static hosting.

The index is a mini-feed for objects prepared for inspection. It is not a
detector and does not decide object identity.

### BTS time machine benchmark

`benchmarks/time_machine/frozen_manifest.json` records a frozen cohort of 60
BTS-reported unusual objects and 520 BTS-reported SN Ia controls, with citations
for every object and a fingerprint of the Argus scoring implementation. To
document a separate cohort before any replay, use
`python -m scripts.build_timemachine_manifest --output <new-path>`; it does not
overwrite a frozen manifest. Cohort selection is deterministic for the same BTS
export, but the public export can change.

After the manifest is committed, run `python -m scripts.run_timemachine` from
the repository root. It reads public ALeRCE ZTF light curves sequentially,
paces requests, and caches raw responses under ignored
`data/timemachine_cache/`. It writes `benchmarks/time_machine/results.json`
and a static report with machine-readable results in `docs/timemachine/`.
The runner does not send reports or object labels to any astronomy service.

BTS peak time (JD − 2,458,000, plus 57,999.5 to obtain MJD) is the replay
cutoff, **not a verified identification date**. Public TNS report probes
returned HTTP 403, so a peak may be before or after identification. The replay
filters by observation MJD, not the historical date a measurement became
accessible. It excludes current classification metadata and uses at most 20
chronological checkpoints. Recall, false-positive rate, and precision are
conditional on fetched objects with at least three usable detections by peak.
Lead times are relative to peak, and precision applies to the frozen
case-control mix, not a live alert stream.

## Batch Case-File Generation (Phase 2Q)

Multiple local objects from one pull date can be built into a review queue with:

```bash
python -m scripts.build_casefiles_batch --date 2026-05-20 --limit 10 --write-markdown --write-figures --write-html --write-index
```

The batch builder discovers deterministic sorted OIDs from local Parquet/raw
data, or uses explicit IDs passed with `--oids`. It calls the existing
single-object case-file builder for each object, can write Markdown, HTML, and
figures for each case, and can refresh the static index at the end. Per-object
failures are recorded in the summary so one difficult object does not hide the
rest of the queue; `--fail-fast` is available when stopping early is preferable.

This is still a case-file review queue. It does not add an anomaly-ranking model
or decide object identity.

## Public Review Queue Demo (Phase 2S)

The public demo now includes a small multi-object review queue generated from
local batch outputs. Curated artifacts are committed under `examples/` for repo
browsing and mirrored under `docs/examples/` for GitHub Pages. These bundles
contain case-file JSON, Markdown, HTML, and generated figures where available;
they do not include raw broker responses, Parquet tables, tensors, or local
`data/` outputs.

The demo index is a case-file review index for objects prepared for inspection.
It is not an anomaly-ranking model.

## Next

Add richer comparator families once they can be evaluated with the same
plain-language limitations and residual summaries. Add more optional
catalog-context adapters only when they can preserve the same opt-in,
metadata-only behavior. Each step is evaluated against the governing standard in
[`docs/ARGUS_VISION.md`](docs/ARGUS_VISION.md): does it help Argus build a
better scientific case from unusual public data?

Reference projects and future integration cautions are tracked in
[`docs/ARGUS_NEXT_INTEGRATIONS.md`](docs/ARGUS_NEXT_INTEGRATIONS.md).
