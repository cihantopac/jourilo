# Jourilo 1.8

## 1.8.2 (2026-12-29)

The rules and the run format are those of 1.8.0. Details are in the [changelog](../CHANGELOG.md).

- **Covered focus is measured at rest.** On a page that scrolls smoothly, `jourilo/focus-obscured` was read while the page
  was still moving. It named elements that only passed behind a fixed bar, missed some that stopped there, and the list
  changed from run to run.

## 1.8.1 (2026-12-29)

The rules and the run format are those of 1.8.0. Details are in the [changelog](../CHANGELOG.md).

- **An embedded page is no longer called a keyboard trap.** `jourilo/keyboard-trap` reported every `<iframe>` with several
  controls (a map, a video, a live demo), because the page's focused element stays the frame while Tab moves inside it.
- **Faster keyboard walk.** Only the focus stops whose styles do not show the focus are photographed. On a small server
  without a graphics card the step takes about half the time on two of three pages of a real site, and a third less on the
  other.
- **No verdict on a stop the page took focus from** while it was being looked at.

## 1.8.0 (2026-12-28)

A minor release about time. The rules and the run format are those of 1.7.0. Details are in the
[changelog](../CHANGELOG.md).

- **Faster on sites that never go quiet.** A page that keeps a request open (a tracking call nobody answers, a long poll)
  used to cost 5 seconds in every capture. The first such page is still waited for in full, later ones are not. One real
  site, 5 pages in two sizes: 118 s before, 49 s now, the same 39 findings.
- **See the site during the run.** With `--json`, `step` lines say what is being done with which page, and name a picture of
  its first screen as soon as it is written. The first one comes while pages are still being looked for.
- **Contrast on moving elements.** Elements that float or pulse are measured instead of being left for a person.
