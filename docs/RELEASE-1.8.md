# Jourilo 1.8.0

## 1.8.0 (2026-12-28)

A minor release about time. The rules and the run format are those of 1.7.0. Details are in the
[changelog](../CHANGELOG.md).

- **Faster on sites that never go quiet.** A page that keeps a request open (a tracking call nobody answers, a long poll)
  used to cost 5 seconds in every capture. The first such page is still waited for in full, later ones are not. One real
  site, 5 pages in two sizes: 118 s before, 49 s now, the same 39 findings.
- **See the site during the run.** With `--json`, `step` lines say what is being done with which page, and name a picture of
  its first screen as soon as it is written. The first one comes while pages are still being looked for.
- **Contrast on moving elements.** Elements that float or pulse are measured instead of being left for a person.
