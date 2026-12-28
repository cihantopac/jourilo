# Jourilo CLI reference

<!-- Generated from src/cli/registry.ts by scripts/build.mjs. Do not edit by hand. -->

Every command prints human-readable text, or JSON with `--json`. Errors go to stderr; with `--json` they are
`{"error":{"code","message","hint"}}` with a stable `code`. Exit codes: 0 ok, 1 failed gate or error, 2 usage,
3 blocked by a safety rule (unsafe URL/path, robots.txt, policy), 4 browser unavailable, 5 no page could be loaded,
6 stopped early by SIGINT/SIGTERM or `--max-duration` (a partial run is still written; a second signal exits 130).

Global options: `--json`, `--workspace DIR` (default `.jourilo`, or `JOURILO_WORKSPACE`), `--quiet`. With `--json`,
progress lines on stderr are JSON too: `{"type":"progress","message":"…","at":"<ISO time>"}`. Lines from the audit
pipeline also carry `phase` (launch, discover, setup, capture, step, metrics, forms or report; `rules` is reserved and not
emitted yet) and, where known exactly, `done`, `total`, `url` and `viewport`. `done` counts the steps of that phase
finished before this step started, so the last line of a phase has `done` = `total` − 1; the phase is over when the
next phase's first line arrives or the run ends. `url` is redacted like the message, and the `message` text is the
same as the plain line (see docs/RUN-FORMAT.md). `--workspace` is also the output directory: every run is written
to `DIR/runs/<id>/` (there is no separate `--output-dir`).

## Understand

### `jourilo discover`

Product intelligence: map a repository (frameworks, routes, design system, i18n, auth, analytics) or a website (pages, conversion points, services).

```
jourilo discover <path|url> [--pages 10] [--ignore-robots] [--allow-private] [--deny-local]
```

```
Options:
  --pages N           Pages to read when mapping a website (default 10)
  --ignore-robots     Ignore robots.txt (only for sites you own or are authorized to test)
  --allow-private     Allow private-network hosts (10.x, 192.168.x, ...)
  --deny-local        Refuse local targets (localhost, 127.0.0.1, [::1], *.localhost, *.test) (exit 3); a redirect or request to one is blocked by the network guard and listed in the limitations;
                      JOURILO_DENY_LOCAL=1 does the same
  --proxy URL         Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                      default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                      in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                      checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                      for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                      loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST  Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                      the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST  Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA     Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H    Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                      to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                      elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                      Accept invalid or self-signed certificates in the browser (test environments only); the network
                      guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                      Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                      does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                      where the system denies the sandbox (containers, some Linux CI kernels)
```

## Audit

### `jourilo audit`

Audit a website URL or a static build directory in a real browser (accessibility, UX, responsive, performance, reliability, conversion).

```
jourilo audit <url|dir> [--pages 6] [--viewports desktop,mobile] [--url /path ...] [--repo .] [--fail-on serious] [--budget LCP=2000]
```

```
Options:
  --pages N            Pages to audit after discovery (default 6; 1 = only the target; 0 is a usage error)
  --depth N            Link depth for discovery (default 3)
  --url PATH           Audit exactly these paths/URLs on the target origin (repeatable; skips discovery)
  --include PATH       Add pages to discovery (repeatable)
  --viewports LIST     desktop, laptop, tablet, mobile, reflow (320px) or WIDTHxHEIGHT (default desktop,mobile)
  --browser NAME       chromium (default), firefox, webkit, chrome, msedge
  --headed             Show the browser window instead of running headless
  --locale TAG         Browser locale for every page (e.g. tr-TR); sets Accept-Language and navigator.language
  --timeout SECS       Per-page navigation timeout in seconds (default 30)
  --wait-for SELECTOR  Capture each page only once this element is visible (client-rendered pages); if it never appears within
                       --timeout the page is still audited, with a limitation. Each capture records how it loaded
  --throttle           Simulate a mid-range phone network and 4x CPU slowdown (Chromium)
  --runs N             Visits per page and viewport for lab metrics; reports the median and range (default 1, max 9)
  --no-keyboard        Skip the keyboard-only walk
  --auth FILE          Playwright storage state for authenticated pages (see docs/PRIVACY.md)
  --timezone ZONE      IANA time zone for every page (e.g. Europe/Istanbul)
  --clock ISO          Freeze the page's Date at this date-time (e.g. 2026-11-03T22:30:00+03:00); timers keep running
  --setup-journey REF  Run this journey first (an id or a .json file) and audit the state it leaves, e.g. a chosen theme or
                       a dismissed banner; it follows the journeys safety policy and starts from --auth
  --mask SELECTOR      Extra elements to black out in screenshots (repeatable)
  --repo PATH          Map findings to likely source files in this repository (and read its brand/search context)
  --brand SLUG         Markilo brand to check design consistency against (default: master brand)
  --ignore-robots      Ignore robots.txt (only for sites you own or are authorized to test)
  --allow-private      Allow private-network hosts (10.x, 192.168.x, ...)
  --deny-local         Refuse local targets (localhost, 127.0.0.1, [::1], *.localhost, *.test) (exit 3); a redirect or request to one is blocked by the network guard and listed in the limitations;
                       JOURILO_DENY_LOCAL=1 does the same. Not available with --browser webkit (exit 3). For hosted integrations; a directory target is still served
  --proxy URL          Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                       default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                       in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                       checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                       for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                       loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST   Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                       the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST   Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA      Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H     Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                       to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                       elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                       Accept invalid or self-signed certificates in the browser (test environments only); the network
                       guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                       Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                       does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                       where the system denies the sandbox (containers, some Linux CI kernels)
  --consent            One more visit that accepts the cookie notice on the first page and checks that measurement
                       tags start only then, load and report; the reports are answered in the browser and never
                       sent (only for sites you own or are authorized to test)
  --try                Press the buttons of the first 3 pages and use the search, and report what does nothing or
                       cannot be reached; nothing that sends, deletes or pays is pressed, and requests that change
                       data are stopped in the browser
  --no-forms           Skip the form validation probe
                       (by default, on local hosts, an empty submission is simulated: nothing that sends data
                       leaves the browser, so no database is written; server-side feedback is reported as untested)
  --allow-submit       Really send empty submissions to test server-side validation, on local or other hosts
                       (disposable/test environments you are authorized to use only; never to delete/payment URLs);
                       also lets a --setup-journey submit forms
  --sarif              Also write report.sarif for code scanning
  --fail-on SEVERITY   Exit 1 if a defect at or above this severity exists (CI gate)
  --budget LIST        Exit 1 when a lab metric exceeds its limit, e.g. LCP=2000,CLS=0.05,TBT=300 (LCP, CLS, INP, FCP,
                       TTFB, TBT; ms, CLS unitless). Each capture's median is compared and the worst capture decides;
                       a metric no page measured (INP) is reported as not measured, not as a pass. Combines with --fail-on
  --evidence MODE      full (default) or minimal: keep first screens and only the full-page screenshots findings need; JPEG quality 55
  --run-id ID          Use this run id instead of a generated one (1-64 of A-Z a-z 0-9 _ -); refused (exit 2) if its
                       directory exists, even without a run.json (left by a crashed run)
  --max-duration SECS  Stop after this many seconds (1 to 86400) and write a partial run (exit 6), as SIGINT/SIGTERM do;
                       the page in progress gets up to 3 s to finish, then it is left out; a second signal quits at
                       once (exit 130) after one line on stderr (STOPPED_TWICE with --json)
```

### `jourilo accessibility`

Accessibility-only audit: axe-core WCAG 2.2 rules, keyboard walk, focus visibility, target size, input purpose.

```
jourilo accessibility <url|dir> [audit options]
```

```
Options:
  --pages N            Pages to audit after discovery (default 6; 1 = only the target; 0 is a usage error)
  --depth N            Link depth for discovery (default 3)
  --url PATH           Audit exactly these paths/URLs on the target origin (repeatable; skips discovery)
  --include PATH       Add pages to discovery (repeatable)
  --viewports LIST     desktop, laptop, tablet, mobile, reflow (320px) or WIDTHxHEIGHT (default desktop,mobile)
  --browser NAME       chromium (default), firefox, webkit, chrome, msedge
  --headed             Show the browser window instead of running headless
  --locale TAG         Browser locale for every page (e.g. tr-TR); sets Accept-Language and navigator.language
  --timeout SECS       Per-page navigation timeout in seconds (default 30)
  --wait-for SELECTOR  Capture each page only once this element is visible (client-rendered pages); if it never appears within
                       --timeout the page is still audited, with a limitation. Each capture records how it loaded
  --throttle           Simulate a mid-range phone network and 4x CPU slowdown (Chromium)
  --runs N             Visits per page and viewport for lab metrics; reports the median and range (default 1, max 9)
  --no-keyboard        Skip the keyboard-only walk
  --auth FILE          Playwright storage state for authenticated pages (see docs/PRIVACY.md)
  --timezone ZONE      IANA time zone for every page (e.g. Europe/Istanbul)
  --clock ISO          Freeze the page's Date at this date-time (e.g. 2026-11-03T22:30:00+03:00); timers keep running
  --setup-journey REF  Run this journey first (an id or a .json file) and audit the state it leaves, e.g. a chosen theme or
                       a dismissed banner; it follows the journeys safety policy and starts from --auth
  --mask SELECTOR      Extra elements to black out in screenshots (repeatable)
  --repo PATH          Map findings to likely source files in this repository (and read its brand/search context)
  --brand SLUG         Markilo brand to check design consistency against (default: master brand)
  --ignore-robots      Ignore robots.txt (only for sites you own or are authorized to test)
  --allow-private      Allow private-network hosts (10.x, 192.168.x, ...)
  --deny-local         Refuse local targets (localhost, 127.0.0.1, [::1], *.localhost, *.test) (exit 3); a redirect or request to one is blocked by the network guard and listed in the limitations;
                       JOURILO_DENY_LOCAL=1 does the same. Not available with --browser webkit (exit 3). For hosted integrations; a directory target is still served
  --proxy URL          Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                       default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                       in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                       checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                       for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                       loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST   Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                       the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST   Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA      Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H     Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                       to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                       elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                       Accept invalid or self-signed certificates in the browser (test environments only); the network
                       guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                       Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                       does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                       where the system denies the sandbox (containers, some Linux CI kernels)
  --consent            One more visit that accepts the cookie notice on the first page and checks that measurement
                       tags start only then, load and report; the reports are answered in the browser and never
                       sent (only for sites you own or are authorized to test)
  --try                Press the buttons of the first 3 pages and use the search, and report what does nothing or
                       cannot be reached; nothing that sends, deletes or pays is pressed, and requests that change
                       data are stopped in the browser
  --no-forms           Skip the form validation probe
                       (by default, on local hosts, an empty submission is simulated: nothing that sends data
                       leaves the browser, so no database is written; server-side feedback is reported as untested)
  --allow-submit       Really send empty submissions to test server-side validation, on local or other hosts
                       (disposable/test environments you are authorized to use only; never to delete/payment URLs);
                       also lets a --setup-journey submit forms
  --sarif              Also write report.sarif for code scanning
  --fail-on SEVERITY   Exit 1 if a defect at or above this severity exists (CI gate)
  --budget LIST        Exit 1 when a lab metric exceeds its limit, e.g. LCP=2000,CLS=0.05,TBT=300 (LCP, CLS, INP, FCP,
                       TTFB, TBT; ms, CLS unitless). Each capture's median is compared and the worst capture decides;
                       a metric no page measured (INP) is reported as not measured, not as a pass. Combines with --fail-on
  --evidence MODE      full (default) or minimal: keep first screens and only the full-page screenshots findings need; JPEG quality 55
  --run-id ID          Use this run id instead of a generated one (1-64 of A-Z a-z 0-9 _ -); refused (exit 2) if its
                       directory exists, even without a run.json (left by a crashed run)
  --max-duration SECS  Stop after this many seconds (1 to 86400) and write a partial run (exit 6), as SIGINT/SIGTERM do;
                       the page in progress gets up to 3 s to finish, then it is left out; a second signal quits at
                       once (exit 130) after one line on stderr (STOPPED_TWICE with --json)
```

### `jourilo conversion`

Conversion-focused audit: CTAs, value proposition, trust signals, form friction, pricing clarity (as hypotheses).

```
jourilo conversion <url|dir> [audit options]
```

```
Options:
  --pages N            Pages to audit after discovery (default 6; 1 = only the target; 0 is a usage error)
  --depth N            Link depth for discovery (default 3)
  --url PATH           Audit exactly these paths/URLs on the target origin (repeatable; skips discovery)
  --include PATH       Add pages to discovery (repeatable)
  --viewports LIST     desktop, laptop, tablet, mobile, reflow (320px) or WIDTHxHEIGHT (default desktop,mobile)
  --browser NAME       chromium (default), firefox, webkit, chrome, msedge
  --headed             Show the browser window instead of running headless
  --locale TAG         Browser locale for every page (e.g. tr-TR); sets Accept-Language and navigator.language
  --timeout SECS       Per-page navigation timeout in seconds (default 30)
  --wait-for SELECTOR  Capture each page only once this element is visible (client-rendered pages); if it never appears within
                       --timeout the page is still audited, with a limitation. Each capture records how it loaded
  --throttle           Simulate a mid-range phone network and 4x CPU slowdown (Chromium)
  --runs N             Visits per page and viewport for lab metrics; reports the median and range (default 1, max 9)
  --no-keyboard        Skip the keyboard-only walk
  --auth FILE          Playwright storage state for authenticated pages (see docs/PRIVACY.md)
  --timezone ZONE      IANA time zone for every page (e.g. Europe/Istanbul)
  --clock ISO          Freeze the page's Date at this date-time (e.g. 2026-11-03T22:30:00+03:00); timers keep running
  --setup-journey REF  Run this journey first (an id or a .json file) and audit the state it leaves, e.g. a chosen theme or
                       a dismissed banner; it follows the journeys safety policy and starts from --auth
  --mask SELECTOR      Extra elements to black out in screenshots (repeatable)
  --repo PATH          Map findings to likely source files in this repository (and read its brand/search context)
  --brand SLUG         Markilo brand to check design consistency against (default: master brand)
  --ignore-robots      Ignore robots.txt (only for sites you own or are authorized to test)
  --allow-private      Allow private-network hosts (10.x, 192.168.x, ...)
  --deny-local         Refuse local targets (localhost, 127.0.0.1, [::1], *.localhost, *.test) (exit 3); a redirect or request to one is blocked by the network guard and listed in the limitations;
                       JOURILO_DENY_LOCAL=1 does the same. Not available with --browser webkit (exit 3). For hosted integrations; a directory target is still served
  --proxy URL          Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                       default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                       in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                       checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                       for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                       loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST   Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                       the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST   Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA      Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H     Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                       to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                       elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                       Accept invalid or self-signed certificates in the browser (test environments only); the network
                       guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                       Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                       does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                       where the system denies the sandbox (containers, some Linux CI kernels)
  --consent            One more visit that accepts the cookie notice on the first page and checks that measurement
                       tags start only then, load and report; the reports are answered in the browser and never
                       sent (only for sites you own or are authorized to test)
  --try                Press the buttons of the first 3 pages and use the search, and report what does nothing or
                       cannot be reached; nothing that sends, deletes or pays is pressed, and requests that change
                       data are stopped in the browser
  --no-forms           Skip the form validation probe
                       (by default, on local hosts, an empty submission is simulated: nothing that sends data
                       leaves the browser, so no database is written; server-side feedback is reported as untested)
  --allow-submit       Really send empty submissions to test server-side validation, on local or other hosts
                       (disposable/test environments you are authorized to use only; never to delete/payment URLs);
                       also lets a --setup-journey submit forms
  --sarif              Also write report.sarif for code scanning
  --fail-on SEVERITY   Exit 1 if a defect at or above this severity exists (CI gate)
  --budget LIST        Exit 1 when a lab metric exceeds its limit, e.g. LCP=2000,CLS=0.05,TBT=300 (LCP, CLS, INP, FCP,
                       TTFB, TBT; ms, CLS unitless). Each capture's median is compared and the worst capture decides;
                       a metric no page measured (INP) is reported as not measured, not as a pass. Combines with --fail-on
  --evidence MODE      full (default) or minimal: keep first screens and only the full-page screenshots findings need; JPEG quality 55
  --run-id ID          Use this run id instead of a generated one (1-64 of A-Z a-z 0-9 _ -); refused (exit 2) if its
                       directory exists, even without a run.json (left by a crashed run)
  --max-duration SECS  Stop after this many seconds (1 to 86400) and write a partial run (exit 6), as SIGINT/SIGTERM do;
                       the page in progress gets up to 3 s to finish, then it is left out; a second signal quits at
                       once (exit 130) after one line on stderr (STOPPED_TWICE with --json)
```

## Journeys

### `jourilo journeys`

Discover, list, validate and run user journeys (reusable scenarios with explicit success criteria).

```
jourilo journeys <suggest [url|dir|run]|list|validate [files]|run [ids] --base <url|dir>>
```

```
Subcommands:
  suggest [url|dir|run]  Derive journeys from a site (or an existing run) into .jourilo/journeys/*.json
  list                   List journey files
  validate [files]       Check journey files against the schema
  run [ids|files]        Run journeys against --base <url|dir>

Suggest options:
  --pages N              Pages to read when deriving journeys from a site (default 8)
  --force                Overwrite journey files that already exist (by default existing files are kept)
  --allow-private        Allow private-network hosts (10.x, 192.168.x, ...)
  --deny-local           Refuse local targets (localhost, 127.0.0.1, [::1], *.localhost, *.test) (exit 3); a redirect or request to one is blocked by the network guard and listed in the limitations;
                         JOURILO_DENY_LOCAL=1 does the same
  --proxy URL            Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                         default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                         in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                         checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                         for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                         loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST     Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                         the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST     Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA        Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H       Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                         to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                         elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                         Accept invalid or self-signed certificates in the browser (test environments only); the network
                         guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                         Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                         does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                         where the system denies the sandbox (containers, some Linux CI kernels)

Run options:
  --base URL|DIR         The site or static build to run against (required)
  --browser NAME         chromium (default), firefox, webkit, chrome, msedge
  --headed               Show the browser window instead of running headless
  --timeout SECS         Per-step timeout in seconds (default 10)
  --repo PATH            Map failed steps to likely source files in this repository (a directory --base implies it)
  --viewport LIST        desktop, mobile, … (default: the journey's own viewport or desktop)
  --var key=value        Test data for {{key}} placeholders (also JOURILO_VAR_KEY env vars)
  --allow-submit         Allow form submission on non-local hosts (authorized test environments only)
  --allow-destructive    Allow irreversible/payment actions — local hosts with sandbox data only
  --allow-origin ORIGIN  Let the page, its popups and new tabs navigate to another origin you are authorized to test
                         (e.g. a test IdP); any other origin is blocked in every tab
  --trace                Record a Playwright trace per journey (contains typed values; keep private);
                         refused with --extra-header, since a trace records header values
  --auth FILE            Playwright storage state for signed-in journeys
  --save-auth FILE       After a passing sign-in journey (exactly one), save its session for --auth (test accounts only)
  --timezone ZONE        IANA time zone for the page (e.g. Europe/Istanbul)
  --clock ISO            Freeze the page's Date at this date-time (e.g. 2026-11-03T22:30:00+03:00); timers keep running
  --evidence MODE        full (default) or minimal: keep only the screenshots of the failed step, the step before it and the last step
  --repeat N             Run each journey N times (max 10); mixed outcomes are reported as flaky
  --allow-private        Allow private-network hosts (10.x, 192.168.x, ...)
  --deny-local           Refuse local targets (localhost, 127.0.0.1, [::1], *.localhost, *.test) (exit 3); a redirect or request to one is blocked by the network guard and listed in the limitations;
                         JOURILO_DENY_LOCAL=1 does the same. Not available with --browser webkit (exit 3)
  --proxy URL            Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                         default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                         in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                         checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                         for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                         loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST     Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                         the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST     Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA        Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H       Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                         to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                         elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                         Accept invalid or self-signed certificates in the browser (test environments only); the network
                         guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                         Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                         does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                         where the system denies the sandbox (containers, some Linux CI kernels)
  --fail-on-failure      Exit 1 when a journey fails

Safety: payment, purchase, delete and cancel actions are never performed on non-local hosts; form submission
on non-local hosts needs --allow-submit. The policy is checked twice: on the element about to be clicked or
pressed (its name, link target, form action and identifiers — icon-only buttons included), and on every request
the page then sends (form posts, DELETE, requests to delete/cancel/payment endpoints, navigation to other
origins). Blocked steps are reported, not skipped silently.
```

## Experiment

### `jourilo experiment`

Plan and analyze experiments: sample size, plans from conversion hypotheses, significance and SRM checks on your data.

```
jourilo experiment <size|plan|analyze> …
```

```
Subcommands:
  size     --baseline 4% --mde 10% [--absolute] [--alpha 0.05] [--power 0.8] [--variants 2] [--daily-traffic N]
  plan     --finding <fingerprint> [--run latest] [--baseline 4%] [--mde 10%] [--daily-traffic N]
  analyze  --control 120/2400 --variant 150/2380 [--alpha 0.05] [--expected-share 0.5] [--planned N]
           [--sequential [--tau 0.1]]
  analyze  --from <adapter>:<id> [--metric M] [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--control-key K]
           [--alpha …] [--expected-share …] [--tau 0.1 | --fixed [--planned N]] [--allow-private]

analyze modes:
  fixed        one look at a planned sample: two-proportion z-test, p-value and CI. Default for --control/--variant.
  --sequential mSPRT (mixture sequential probability ratio test): an always-valid p-value and confidence sequence,
               so the experiment may be checked after every batch and stopped at the first look that says stop.
               Default with --from, since a live experiment is checked repeatedly; --fixed opts out there.
  --tau T      standard deviation of the normal mixing distribution on the difference in rates, in (0, 1]
               (default 0.1); sequential only. Each run is one look without history: once a look says stop, act on it.
  --planned N  fixed only: warns about peeking while fewer than N visitors per arm have arrived.

--from reads the numbers, read-only, from an analytics tool (keys from the environment only, never printed):
  posthog:<id|flag-key>      POSTHOG_API_KEY (personal key: experiment:read, query:read); POSTHOG_HOST
                             (default https://us.posthog.com), POSTHOG_PROJECT_ID (default @current).
                             --metric picks a primary metric by name or uuid (default: the first); funnel
                             metrics only
  growthbook:<exp_id|key>    GROWTHBOOK_API_KEY; GROWTHBOOK_HOST (default https://api.growthbook.io).
                             --metric picks a metric by id or name (default: the first goal); binomial or
                             proportion metrics only
  amplitude:<flag-key>       AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY; AMPLITUDE_HOST (default
                             https://amplitude.com). --metric EVENT (the conversion event) and --start are
                             required; --end defaults to today; --control-key names the control variant
                             (default control). Amplitude's funnel API does not list the flag's variants, so a
                             missing third arm of a multi-arm experiment cannot be detected
--start, --end and --control-key apply only to amplitude; PostHog and GrowthBook use the experiment's own window.
--allow-private  lets a self-hosted PostHog or GrowthBook on a private network address (10.x, 192.168.x, ...) be
                 reached; without it the guard refuses LAN hosts. Plain http is then accepted for a private IP literal.
Requests go through Jourilo's network guard and HTTPS_PROXY / NO_PROXY. A rate limit (429), a failed page or a
missing variant makes the data incomplete: analyze then refuses and says why, instead of computing on partial numbers.

Jourilo never invents traffic, conversions or effects: every number comes from you or from the formulas.
```

## Improve

### `jourilo optimize`

Plan (and with --apply, make) minimal source fixes for located findings; shows diffs, writes one reversible change.

```
jourilo optimize [run=latest] --repo <path> [--rule id ...] [--apply]
```

```
Deterministic fixers (others are reported with source candidates for a person or agent to fix):
  axe/html-has-lang, jourilo/missing-viewport-meta, jourilo/input-purpose, jourilo/focus-visible, jourilo/paste-blocked,
  jourilo/unsized-images, jourilo/placeholder-label, jourilo/button-implicit-submit, jourilo/focus-obscured
Options:
  --repo PATH      Repository to fix (default: the run's repo, else the current directory)
  --rule ID        Only fix findings of this rule (repeatable)
  --finding ID     Only fix this finding, by fingerprint (repeatable)
  --apply          Write the changes
Without --apply nothing is written. With --apply, all files are written as one change: each file must be unchanged
since the plan, writes are atomic, an interrupted apply is undone, and `jourilo rollback <id>` restores the files
(git is not required).
Afterwards run `jourilo verify <run>` to repeat the audit and compare.
```

### `jourilo verify`

Repeat a run with the same scope (pages, viewports) after a change and compare: fixed, new, persisting, metric deltas.

```
jourilo verify <baseline-run> [--target url|dir] [--fail-on-regression]
```

```
Options:
  --target URL|DIR       Where to repeat the audit (default: the baseline run's target)
  --repo PATH            Repository for source mapping (default: the baseline run's repo)
  --deny-local           Refuse a local target (localhost, 127.0.0.1, [::1], *.localhost, *.test) with exit 3; a redirect to one is blocked by the network guard and listed in the limitations;
                         JOURILO_DENY_LOCAL=1 does the same. Not available with --browser webkit (exit 3)
  --proxy URL            Chain to an upstream HTTP proxy (http://[user:password@]host:port) behind the network guard;
                         default HTTPS_PROXY / HTTP_PROXY (either case; prefer the variable for credentials, argv shows
                         in ps). NO_PROXY is decided per destination host (NO_PROXY=* = no proxy). The guard resolves and
                         checks every destination itself, then tunnels to the checked address (CONNECT ip:443, and ip:80
                         for plain HTTP; a proxy that refuses port 80 fails those requests: give an https:// target);
                         loopback connects directly. The run records the proxy without its credentials
  --allow-hosts LIST     Only these hosts may be reached (comma-separated or repeated; *.example.com = its subdomains);
                         the target's own host is always allowed. Other hosts are refused and listed in the limitations
  --block-hosts LIST     Refuse these hosts (e.g. *.tracker.example); refused requests are listed in the limitations
  --user-agent UA        Send this User-Agent (also navigator.userAgent) instead of the browser's own; recorded in the run
  --extra-header H       Add a request header "Name: value" (repeatable), sent only to the target's origin, never
                         to other hosts: Jourilo makes those requests itself, so the headers cannot follow a redirect
                         elsewhere (a redirect is followed without them). The run records the names, never the values
  --ignore-https-errors
                         Accept invalid or self-signed certificates in the browser (test environments only); the network
                         guard still checks every destination, and the run lists it in the limitations
  --chromium-sandbox
                         Keep Chromium's own process sandbox (Playwright disables it by default); JOURILO_CHROMIUM_SANDBOX=1
                         does the same. Chromium, Chrome and Edge only (a usage error with Firefox or WebKit). Fails to launch
                         where the system denies the sandbox (containers, some Linux CI kernels)
                         Without --allow-hosts / --block-hosts, the baseline run's lists are used again (give an empty
                         value, --allow-hosts "", to drop one); so are its
                         --user-agent and --ignore-https-errors. Header values are never stored: a baseline that sent
                         --extra-header needs the headers again (exit 2 without them)
  --fail-on-regression   Exit 1 when new serious or critical defects appear
```

### `jourilo checkpoint`

Record a git checkpoint of the working tree (no commits, branches or stash entries are created).

```
jourilo checkpoint [--repo .] [--note text] | checkpoint diff [id=latest]
```

### `jourilo rollback`

Undo an applied fix (or restore a checkpoint) without overwriting later edits; requires --yes. The rollback can itself be undone.

```
jourilo rollback <id|latest> --yes [--repo .] [--file path ...] [--force]
```

```
For a change made by `optimize --apply` (or a previous rollback), a file is restored only while it still
holds exactly what Jourilo wrote. A file edited afterwards is reported as a conflict and left alone; --force restores
it anyway after saving the current bytes under .jourilo/checkpoints/<id>/conflicts/.
For a checkpoint made with `jourilo checkpoint`, every tracked file changed since then is restored (everything you
or an agent changed in the meantime); the current bytes are kept, and the printed id undoes the rollback.
Untracked files created after a checkpoint are listed, never deleted.
```

## Results

### `jourilo report`

Re-render the report for a run (html, markdown, sarif or json) — default: latest run.

```
jourilo report [run-id|latest|path] [--format html|md|sarif|json] [--baseline run-id]
```

```
Options:
  --format FMT     html (default), md, sarif or json; sarif and json print to stdout
  --baseline RUN   Include a comparison with this earlier run
  --stdout         With --format md, print the Markdown instead of only writing the file
```

### `jourilo compare`

Compare two runs (before/after): fixed, new and persisting findings plus lab metric deltas.

```
jourilo compare <baseline-run> [head-run=latest] [--fail-on-regression]
```

### `jourilo runs`

List stored runs in the workspace (.jourilo/runs).

```
jourilo runs [trend [--target URL]]
```

```
Subcommands:
  trend            Defects per capture, critical and serious defects, LCP and CLS for every page and viewport across the
                   runs of one target, oldest first. Partial and no-page-loaded runs are left out and counted. A finding with no
                   viewport is counted at every viewport of its page. LCP and CLS are the median over a page's captures in a run.

Options:
  --target URL     With trend, the target to follow (default: the target of the latest run)
```

### `jourilo finding`

Add a judgment (AI inference or user input) to a run, tied to evidence in that run; never mixed with measurements.

```
jourilo finding add --run <id> --title … --category usability --description … --evidence screenshots/x.jpg [--by agent|user] | finding dismiss <id> --run <run> --reason "<text>" [--by user|agent] | finding undismiss <id> [--run <run>]
```

```
Subcommands:
  add                  Record a judgment tied to evidence in a run
  dismiss <id>         Mark a finding as not a problem; it is kept out of later runs and listed as dismissed
  undismiss <id>       Remove a dismissal; the next run reports the finding again

add options:
  --run ID             Run to add to (default latest)
  --title TEXT         Short title (required)
  --category NAME      accessibility, usability, responsive, performance, conversion, reliability, content or design-system (required)
  --description TEXT   What is wrong and why it matters (required)
  --evidence FILE      Screenshot or file inside the run, e.g. screenshots/home-desktop.jpg (required, repeatable)
  --kind KIND          defect, hypothesis or needs-review (default: hypothesis for conversion, else needs-review)
  --severity LEVEL     critical, serious, moderate, minor or info (default minor)
  --confidence LEVEL   low, medium or high (AI judgments are capped at medium)
  --impact TEXT        Who is affected and how
  --recommendation TEXT  What to change
  --url URL            Page the finding is about (default: the run's first page)
  --viewport NAME      Viewport the finding was seen in (e.g. desktop, mobile)
  --by WHO             agent (default) or user

dismiss options:
  --run ID             Run to apply it to now (default latest)
  --reason TEXT        Why this is not a problem (required)
  --by WHO             user (default) or agent

undismiss options:
  --run ID             Also bring the finding back into this run
```

## System

### `jourilo agent`

Install Jourilo instructions for other agents: bare /jourilo Claude skill, Codex (AGENTS.md), Cursor rule.

```
jourilo agent <list|install <claude-skill|codex|cursor>> [--project .] [--command "npx jourilo"] [--write]
```

```
Without --write the file content and destination are printed and nothing is written.
```

### `jourilo bench`

Benchmark detection quality on fixture sites with known defects (recall, false positives, source accuracy).

```
jourilo bench [fixtures-dir=fixtures/sites] [--only name] [--record docs/evaluation/bench-history.jsonl]
```

### `jourilo rules`

List every rule Jourilo can report, with category, severity and kind (machine-readable with --json).

```
jourilo rules list [--json]
```

```
Subcommand:
  list   Native rules (jourilo/…, perf/…, conv/…, ux/…, a11y/…, journey/…, design/…) and the axe/<id> and
         axe-review/<id> rules a run enables from axe-core 4.14.0. Severity is "varies" when it depends on
         what was measured; kind is "varies" for a rule that reports a defect or, when unsure, a needs-review
         item. With --json: {"jourilo": <version>, "axe": <axe-core version>, "rules": [{id, category,
         severity, kind, title, standards}, …]}.
```

### `jourilo serve`

Serve a static build directory on 127.0.0.1 (for audits and journeys of static sites).

```
jourilo serve <dir> [--port 4173]
```

### `jourilo setup`

Download the Playwright browser build Jourilo drives (Chromium by default, ~150 MB, one time).

```
jourilo setup [--browser chromium|firefox|webkit]
```

### `jourilo doctor`

Check the toolchain: Node.js, playwright-core, browsers, axe-core.

```
jourilo doctor
```
