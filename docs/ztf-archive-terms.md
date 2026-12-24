# ZTF history retention and provider terms

Argus retrieves the history of individual Zwicky Transient Facility (ZTF)
objects selected for case-file review through [ALeRCE's public API](https://alerce.readthedocs.io/en/stable/apis.html).
The public API does not require credentials. It is a shared service, not a
guaranteed feed: [the LAPA access guide](https://lapa.cbpf.br/help/access)
describes per-IP rate limiting and asks clients not to loop over hundreds of
objects. No numerical quota is assumed. Argus spaces calls by at least 0.5
seconds by default, retries HTTP 429 a bounded number of times, and respects
a supplied `Retry-After`.

Keep only the object history needed to build and reproduce case files. The
archive is local under the ignored `data/archive/ztf/` directory, with a
manifest recording the source and retrieval time. Do not scrape the full
alert stream or commit archive files, raw broker responses, or bulk data to
Git. A public case file presents selected evidence, not a mirror of broker
data. The public endpoints are not a blanket redistribution license; review
provider guidance before publishing raw records or expanding collection.

Credit ZTF for the observations and ALeRCE for broker access and separately
attribute broker labels as reported metadata. See [ZTF's publications and
acknowledgments](https://www.ztf.caltech.edu/page/publications) and
[ALeRCE's citations](https://alerce.science/publications/) for the appropriate
acknowledgments when using their data and services.
