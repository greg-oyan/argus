# Argus data sources for 2027: ZTF and Rubin/LSST

**Access date: 2026-12-23** for all sources below. This report compares documented
public interfaces for retrieving evidence for individual case files, not for
ingesting the full alert stream. API calls and quotas were not tested live.

## ZTF Current Status (as of 2026-12-23)

- **ZTF-3 runs January 1, 2025 through December 31, 2026.** On October 3, 2024,
  ZTF [announced an additional $1.6 million from the NSF](https://www.ztf.caltech.edu/new/nsf-funds-ztf-to-work-with-vera-rubin.html)
  to continue operations in 2025 and 2026 alongside Rubin. The
  [ZTF public release schedule](https://www.ztf.caltech.edu/ztf-public-releases.html)
  lists DR 24 as released on January 22, 2026 and DR 25 as scheduled for
  January 20, 2027. Public data release dates are separate from alert operations.
- **ZTF operations continue through calendar year 2027.** The Caltech Optical
  Observatories [2027A Proposal Call](https://sites.astro.caltech.edu/research/coo/solicit/2027A/Call2027A.html)
  explicitly says that P48 and P60 remain repurposed to support ZTF. Under the
  cooperative agreement, the ZTF Partnership has 80% of the time on those
  telescopes and Caltech retains 20% for its own use.
- **Implication for Argus:** ZTF is not abruptly shutting down on December 31,
  2026. Existing ZTF case-file ingestion remains viable through CY2027, subject
  to broker availability. Keep that path working while planning for Rubin's
  Legacy Survey of Space and Time (LSST) as the primary next-generation alert
  stream.

## Comparison: Rubin/LSST alert brokers

[Rubin Observatory](https://rubinobservatory.org/for-scientists/data-products/alerts-and-brokers)
lists ALeRCE, Fink, and Lasair as full-stream community brokers and says the
alert packets are public with no proprietary period. The brokers' own access
rules still apply. A request cap and a query timeout are different limits.

| Broker | Terms and authentication | Rate or query limits | Formats and protocols |
| --- | --- | --- | --- |
| [ALeRCE](#alerce) | Free, shared public service. No account or key for the public REST API, Python client, or TAP queries. | Per-IP rate limiting (HTTP 429); no numerical quota confirmed. Avoid loops over hundreds of objects. | Multi-Survey REST and Python client: JSON (default), pandas, VOTable. IVOA TAP/ADQL, image stamps, and Avro support with method-specific caveats. |
| [Fink](#fink) | Free, shared public REST without an account. Registration for Kafka Livestream and Data Transfer. | 120-second REST query timeout; no requests-per-hour cap confirmed. Select columns; use Data Transfer for bulk. | REST GET/POST: JSON, CSV, Parquet, VOTable. Kafka via `fink-client`. |
| [Lasair](#lasair) | Free community broker; website account and private API token required. Power-user access is by request. | Standard: 100 calls/hour and up to 10,000 rows/query. Power user: 10,000 calls/hour and up to 1,000,000 rows/query. | REST GET/POST and `lasair` Python client; JSON, SQL `SELECT`, cone searches, object and Sherlock lookups, streaming query outputs. |

### ALeRCE

- **Terms, auth, and limits:** ALeRCE is a free public community broker selected
  for Rubin. The public API and Python client do not require an account, and
  the public TAP examples use no credentials. The
  [LAPA access guide](https://lapa.cbpf.br/help/access) reports IP-based limiting
  with HTTP 429 on excessive requests and advises against looping over hundreds
  of objects. Treat it as a shared service.
- **Formats and evidence:** The [Multi-Survey API tutorial](https://alerce.readthedocs.io/en/stable/tutorials/multisurvey_api.html)
  documents version 2.0 of the `alerce` Python client: set `survey="lsst"` or
  `survey="ztf"` explicitly. The client supports `json` (default), `pandas`, and
  `votable`, with detections and forced photometry available. The
  [API reference](https://alerce.readthedocs.io/en/stable/apis.html) documents
  `get_avro` for Avro alert packets and notes that the Multi-Survey path can
  raise `NotImplementedError`; do not assume raw LSST Avro access via that
  method. The [stamps tutorial](https://alerce.readthedocs.io/en/stable/tutorials/multisurvey_stamps_api.html)
  shows `get_stamps` for LSST image cutouts. [ALeRCE's LSST service overview](https://science.alerce.online/alerce-lsst/)
  describes its ML classifiers, including a preliminary image-stamp classifier
  and a planned forced-photometry light-curve classifier. Treat their outputs
  as external metadata, not prerequisites for building a case file.
- **Tabular queries:** The [services page](https://science.alerce.online/services/)
  and [TAP migration guide](https://science.alerce.online/services/accessing-data-tap/)
  describe IVOA TAP with ADQL as the replacement for direct SQL database
  connections. ALeRCE says the direct database stopped receiving new data on
  July 7, 2026 and scheduled removal of direct connections for around October
  2026. The retirement applied to direct access, not API ingestion or updates.

### Fink

- **Terms, auth, and limits:** No account is required for the free public LSST
  REST API (base URL: `https://api.lsst.fink-portal.org/api/v1`). Fink's
  [object query guide](https://doc.lsst.fink-broker.org/services/api/diaobjectid/)
  says the API is not designed for massive downloads; select only the columns
  you need, or use Data Transfer for bulk retrieval. The
  [Fink performance guide](https://doc.lsst.fink-broker.org/services/api/tips/)
  and [LAPA access guide](https://lapa.cbpf.br/help/access) document a 120-second
  query timeout. The [Fink client guide](https://doc.lsst.fink-broker.org/services/fink_client/)
  documents registration with `finkctl auth register` in `fink-client` v12 for
  Kafka Livestream and Data Transfer.
- **Formats and evidence:** REST GET/POST supports `json`, `csv`, `parquet`, and
  `votable`. Query `/api/v1/objects` for object summaries or `/api/v1/sources`
  for alert history by `diaObjectId`, `/api/v1/fp` for
  [forced photometry](https://doc.lsst.fink-broker.org/services/api/forced_photometry/),
  and `/api/v1/sso` for Solar System objects. The
  [schema guide](https://doc.lsst.fink-broker.org/services/api/definitions/)
  explains the flexible Apache HBase schema and field prefixes that distinguish
  Rubin measurements from Fink additions. The [API reference](https://api.lsst.fink-portal.org/)
  lists endpoint arguments and methods.

### Lasair

- **Terms and auth:** The free community broker requires a website account and
  an API authorization token from **My Profile**. Keep the token private; do
  not share it or commit it to GitHub. The [REST reference](https://lasair-lsst.readthedocs.io/en/main/core_functions/rest-api.html)
  explains how to request power-user access at <lasair-help@mlist.is.ed.ac.uk>:
  provide an institutional email, academic position and affiliation, the
  requested call rate and scientific justification, and whether you hold LSST
  data rights. The request is not an automatic upgrade.
- **Limits:** A standard token allows 100 calls/hour and at most 10,000 rows
  per query. An approved power-user token allows 10,000 calls/hour and at most
  1,000,000 rows per query. Use the LSST REST reference for these limits; the
  [Python client repository README](https://github.com/lsst-uk/lasair_api/blob/main/README.md)
  describes power-user usage as unlimited, contrary to the REST reference.
- **Formats and evidence:** REST GET/POST returns JSON and supports SQL
  `SELECT` queries, cone searches, object lookups, Sherlock sky-context
  annotations, and streaming query outputs. The
  [`lasair` Python client guide](https://lasair-lsst.readthedocs.io/en/main/_sources/core_functions/client.md.txt)
  documents corresponding operations.

## Technical notes for Argus integration

- **Preserve identifiers losslessly.** Rubin IDs such as `r:diaObjectId` (Fink)
  and `oid` (ALeRCE) can be 64-bit integers. Convert them to strings before
  writing JSON for TypeScript consumers. JavaScript `Number` cannot represent
  all integers beyond the safe limit of `2^53 - 1`; converting to a string
  after ordinary `JSON.parse` has already rounded a number cannot recover it.
- **Keep broker and catalog labels separate from evidence.** Say “ALeRCE labels”
  or “the catalog reports,” and retain the source in the case file. Treat
  classification fields as reported metadata, not Argus conclusions.
- **Cache and throttle locally.** Cache responses by broker, survey, and query.
  For small public batches, start with roughly 0.5 seconds between requests,
  slow down on HTTP 429, and honor `Retry-After` if supplied. This is a starting
  policy, not a provider guarantee; enforce stricter limits when applicable,
  including Lasair's hourly cap.

## Recommendation

**Primary: ALeRCE Multi-Survey API (`survey="lsst"`).** This has the lowest
migration cost because Argus already uses ALeRCE for ZTF. The same unauthenticated
client supports both surveys, provides image stamps and forced photometry, and
the broker also offers IVOA TAP/ADQL for tabular queries. Keep the existing ZTF
case-file path running during the transition. This recommendation is for
on-demand and modest batch evidence retrieval, not full-stream consumption.

**Secondary / fallback: Fink LSST REST API.** No credentials are required for
REST, and Parquet, CSV, JSON, and VOTable outputs plus forced photometry make
Fink a useful alternative when ALeRCE is rate-limited or unavailable. Map Fink's
fields independently and preserve their provenance in the case file.

**Not recommended as the primary source: Lasair.** Its useful query and
sky-context features come with account/token management and a default limit of
100 calls/hour. Access beyond that depends on approval for an institutional
power-user token.
