# Argus

Argus looks through public telescope data for objects whose brightness doesn't behave the way simple models expect, then builds a case file showing what looks odd and what to check next.

**Live link:** https://greg-oyan.github.io/argus/workstation/

![Argus workstation](docs/readme-screenshot.png)

## What it does

- Builds case files from public sky-survey measurements, with light curves and suggested next checks.
- Compares brightness patterns with simple models and shows where the measurements differ.
- Records broker and catalog labels as reported metadata, separate from the measurements.
- Offers a hosted workstation, a [static review queue](https://greg-oyan.github.io/argus/examples/index.html), and a [sample case Atom feed](https://greg-oyan.github.io/argus/examples/ZTF18abujsbq/feed.xml).
- Publishes a [replay benchmark](https://greg-oyan.github.io/argus/timemachine/) using a fixed cohort from the Bright Transient Survey (BTS).

**Why it matters:** sky surveys record far more changing objects than people can review. Argus doesn't claim to identify anything. It gathers the evidence so a person can decide what deserves a closer look. In a replay of past observations, it caught the same share of unusual objects as a simple brightness rule (46%) with fewer false alarms (27% versus 46%).

## Status

The hosted workstation, static review queue, sample case files, and BTS replay report are available. The published queue shows six curated sample cases, not a live nightly feed. Optional science integrations and external catalog lookups are opt-in.

## Run it locally

On Linux or macOS with Python 3.10 or later, build a sample case file from the included fixtures and run the offline tests:

```bash
git clone https://github.com/greg-oyan/argus.git
cd argus
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
python -m scripts.build_sample_casefile
python -m pytest -q
```

The sample reports and figures are written to `data/sample_casefiles/`.

## Limits, credits, and links

Argus helps people review observations. It does not identify or physically classify objects. Catalog labels are external metadata only, and the replay rates apply to the covered BTS cohort, not a live alert stream.

See the [reference guide](docs/REFERENCE.md) for architecture, CLI, and frontend documentation. Created by [Gregory Oyan, an AI and analytics consultant in San Diego](https://greg-oyan.github.io/).

### License

The repository code is licensed under the [MIT License](LICENSE). It does not cover third-party data (including ZTF, ALeRCE, SIMBAD, or other catalog data), scripture texts, or images. See [NOTICE.md](NOTICE.md).
