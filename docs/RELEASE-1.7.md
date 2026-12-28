# Jourilo 1.7.0

## 1.7.0 (2026-12-28)

A minor release about accuracy on real sites. No new dependency and no model: everything is measured. Details are in the
[changelog](../CHANGELOG.md).

- **Language:** a page whose `lang` is wrong, sentences left untranslated, short labels that look foreign.
- **`--consent`:** answers the cookie notice once and reports whether measurement starts only after the answer, and at all.
- **`--try`:** presses buttons and uses the search, and reports what does nothing or cannot be reached.
- **Fewer doubts:** contrast is measured from pixels in four more cases, and labels that the page itself settles are settled.
- **Fewer false alarms:** chat boxes, sign-up forms, cookie answers, one-time prices.

`--consent` and `--try` are off by default. Both keep the read-only rules: nothing is submitted, deleted or bought.

### Evidence (2026-12-28, macOS 27, Playwright 1.64.1)

| Check                                       | Result                                                |
| ------------------------------------------- | ----------------------------------------------------- |
| Unit tests                                  | 721 passed                                            |
| Browser tests, in three parts               | 151 passed, 10 skipped                                |
| Fixture benchmark (`npm run bench`)         | 97/97 found, 0 false positives, source location 10/10 |
| Twelve real sites of one owner, 90 captures | 224 undecided items with 1.6.0, 25 with this release  |

### Known limitations (1.7.0)

- The twelve sites share an owner, and seven share a design. `--try` and `--consent` have not been run on many shops.
- Contrast items that pixels settled as passing were checked on fixtures, not one by one on the real sites.
- `--try` does not choose a product or fill a basket.
- The full list is in [LIMITATIONS.md](LIMITATIONS.md).
