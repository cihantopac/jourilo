# run.json format and compatibility

Every audit writes `run.json` (and `manifest.json`) into its run directory. The machine-readable description is
[`schemas/run.schema.json`](../schemas/run.schema.json) (JSON Schema draft 2020-12, shipped in the npm package). The
manifest is described there as `#/$defs/manifest`. The TypeScript source of truth is `src/core/types.ts`.

## Compatibility policy

- `schemaVersion` is `1`.
- Within a `schemaVersion`, fields are only **added**, and an added field is always **optional**. Old runs stay valid.
- Removing a field, renaming it or changing its meaning increments `schemaVersion`.
- `loadRun` (and every command that reads a run) refuses a run with another `schemaVersion` with the error
  `SCHEMA_MISMATCH`.
- Readers must **ignore unknown fields**. The schema never sets `additionalProperties: false`, so a run from a newer
  1.x release still validates against an older schema.
- Absent optional fields mean "not recorded": for example a run without `outcome` was written before that field existed.

## Pages, captures and samples

- `summary.pages` counts **captures** (page URL × viewport), not distinct URLs; its meaning cannot change within
  schema version 1. `summary.captures` repeats it, and `summary.urls` is the number of distinct audited URLs. A run of
  3 URLs in 2 viewports has `urls` 3, `captures` 6 and `pages` 6.
- `sample` is present when discovery found more pages than were audited: `{ discovered, audited, leftOut }`, where
  `leftOut` lists at most 20 of the discovered URLs that were not audited (redacted like other URLs). The same fact is
  stated in `limitations`. `audited` is the number of pages planned from discovery: after a stop (`stoppedBy`,
  Ctrl-C, `--max-duration`) fewer captures may exist than `audited` says (compare `summary.urls`). It is absent for
  `--url` lists, with `--pages 1` (no discovery runs, so no sample is recorded), and when every discovered page was
  audited.
- `pages[].load` records how a capture was taken: `networkIdle` (the network went idle within the settle window) and,
  with `--wait-for <selector>`, `waitedFor` and `found`. `found: false` means the element was not visible within
  `--timeout`; the page was still audited in the state it was in, and `limitations` says so. `settings.waitFor` holds
  the selector, and `jourilo verify` replays it. The field is absent in runs made before 1.3.0.

## Findings seen on several pages

- `findings[].pages` is present when one cause was seen on several pages with the same evidence once volatile tokens
  (CSP nonces, `sha256-…` hashes, UUIDs, long hex or base64-like runs, cache-busting query values, chunk hashes in file
  names, numeric timestamps and the page's own URL) are ignored. It lists every affected page, redacted like `url`, in
  capture order; `url` is the first of them. Only `jourilo/console-errors` and `jourilo/failed-requests` collapse this
  way, within one journey (or none).
- Such a finding is counted once in `summary`; `occurrences` is the sum over its pages and `severity` the highest.
  `pageOccurrences` (optional, since 1.5.0) gives the occurrences on each page by URL; run comparison uses it to
  compare a collapse with another run page by page, so a collapse that exists in only one run is not a change.
- Its `fingerprint` depends on the rule, the normalized evidence and the journey, not on the pages, so it stays stable
  whichever pages a run sampled. A finding seen on one page has no `pages` and keeps the per-page fingerprint of
  earlier releases.
- A console location (`file:line`) is part of the compared evidence, normalized the same way; for an inline script on
  the page itself only the page counts, not the line, which depends on each page's HTML.
- Run comparison (`jourilo verify`, `compare`, `optimize`) keeps the identity these two rules had before: rule, journey
  and page. A finding matches a finding of the same rule and journey that shares at least one page, whatever the
  evidence, so a collapse in either run, or a page that now logs fewer or more errors, is persisting (and changed),
  never fixed plus new (it is "changed" only when severity or the occurrences on a shared page differ). A finding is fixed only when no finding of its rule and journey shows on any of its pages and
  every one of them was checked again. Trends count it on each of its pages. The field is absent in runs made before
  1.4.0.
- Dismissals are keyed by fingerprint. Per-page dismissals made before the finding collapsed keep the collapsed
  finding dismissed when every one of its pages was dismissed for the same rule (a dismissal of a collapsed finding
  records its `pages` and never reaches a single page). The collapsed fingerprint changes when the set of evidence
  changes (for example one more error on every page), or turns back into the per-page fingerprint when a run samples
  only one affected page; those are different findings and come back.

## Budgets

`--budget LCP=2000,CLS=0.05` records `budgets`: one entry per metric with the `limit`, the `worst` value and the
`url` and `viewport` of the capture that had it, and `ok`. The comparison uses each capture's value (the median with
`--runs N`); the worst capture decides, and a value equal to the limit is met. `ok` is `null` when no capture
measured the metric (for example INP, which a scripted visit does not produce): that is neither a pass nor a fail,
and `limitations` says so. A failed budget exits 1, like `--fail-on`; exit 5 and 6 keep their codes.

## manifest.json

`manifest.json` lists every artifact of the run (`files`: `path`, `bytes`, `sha256`; the browser's transient
`browser.pids` is never listed) and, since 1.3.0, what produced them:

- `tool`: `{ name: "jourilo", version }`, the release that made the run.
- `browser`: `{ name, version }`, as in `run.json`.
- `axe`: `{ version, bundled? }`, the axe-core version the pages were checked with (`settings.axe`), or the bundled
  axe-core with `bundled: true` when no page was checked (for example `discover`).
- `scope`: `{ target, urls, viewports }`: the redacted target, the audited URLs (`settings.scope.urls`, or the captured
  pages for journey runs), redacted like other URLs, and the viewport names. On a partial run (stopped early) the URLs
  are the **planned** list, not only the pages that were captured.

The manifest is rewritten whenever the reports are (`report`, `compare`, `finding`), and these fields are taken from
the run.
No secret (proxy credentials, `--extra-header` values) is ever written to it.

## Progress lines

With `--json`, every progress line on stderr is one JSON object:
`{"type":"progress","phase":…,"message":…,"done"?,"total"?,"url"?,"viewport"?,"step"?,"picture"?,"at":"<ISO time>"}`. `message` is the
text of the plain line (trimmed). Lines from the audit pipeline carry `phase`; other lines (stop notices, warnings,
`journeys run` steps) may carry only `message`. A stop line can also carry a `phase` (the phase that was running when
the stop arrived), so do not use the presence of `phase` to tell audit steps from notices.

- `phase` is one of `launch`, `discover`, `setup`, `capture`, `step`, `metrics`, `forms` or `report`. `rules` is reserved:
  no line uses it yet.
- `done` is the number of steps of that phase finished **before** this line's step started, and `total` the number of
  steps the phase will take. The last line of a phase therefore has `done` = `total` − 1. No line says that a step
  finished: a phase is over when the next phase's first line arrives, or when the run ends (the JSON result on stdout).
- The plan line of the capture phase (`Auditing N page(s) × M viewport(s) …`) and the first capture line both carry
  `done: 0`.
- `done` and `total` are left out where Jourilo cannot count exactly (launch, setup, discovery, report); a total is
  never estimated.
- `step` lines (only with `--json`) say what is being done with a page, for a program that shows the run while it works.
  `step` is `find` (opened to look for links, before the captures), `look` (text and code), `picture`, `contrast`,
  `keyboard` or `widgets`; they carry `url`, and `viewport` during a capture. A `picture` line comes when the first screen
  has been photographed and names the file, relative to the run folder, in `picture`. The first `find` step has a
  `picture` too, the site as it looked before the audit; that file is removed when the pages have been found. With `--evidence minimal` a file may
  be removed again at the end of the run, so copy it if you need it later.
- `url` (the page the step works on) is redacted like the message, and `viewport` is the viewport name. No secret
  (proxy credentials, `--extra-header` values) is ever part of a progress line.

## Validating

Use any draft 2020-12 validator against `schemas/run.schema.json`. Only the required keys are guaranteed; treat
everything else as optional.
