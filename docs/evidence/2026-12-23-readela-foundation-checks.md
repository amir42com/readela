# Evidence: checks that can be trusted (2026-12-23)

Work unit: ENT-396, the foundation work before 0.5.0, first phase, under
`docs/project-preflight/ent-396-foundation-before-0.5.0.json`.

This file records what was changed in the tests and what was run. It is dated
evidence, not a statement of current status. Nothing that is packaged changed:
the extension is the 0.4.0 of `main`.

## What changed

- **Firefox 159 and later.** Firefox removed the start argument that let the
  suite open the extension's popup
  ([bug 2054896](https://bugzilla.mozilla.org/show_bug.cgi?id=2054896)). The
  suite now also sets the environment variable that replaced it.
- **Parts.** The suite is divided into ten parts. Each runs in a process and a
  browser of its own, up to four at a time. A part that ends without a report,
  reports no check or runs for more than five minutes fails the run, and so
  does a browser named on the command line that is not there.
- **The popup's font on Linux.** The popup is set in the system's own font. On
  Linux that is whatever the machine was given, and three layout checks failed
  on its width. The suite now uses one stand-in font there. On Windows and
  macOS nothing changed.
- **Scrollbar in the dark theme check.** In Firefox 162 a scrollbar that fades
  over the page was read as part of what the page painted. Scrollbars are left
  out while that one colour is read.
- **Closing check.** What is expected in storage at the end now follows from
  what the part did: a part that makes no bookmark must leave none stored.
- **Test tools.** `puppeteer-core` 25.12.0 to 25.19.0 and `@puppeteer/browsers`
  3.2.3 to 3.3.0. `npm audit` reported four high findings before and none
  after. All were in development tools; the extension has no dependencies.
- **Hosted checks.** `.github/workflows/tests.yml` runs the unit tests, the
  build and the suite in both browsers for every pull request and on `main`.

## What was run

On Linux, headless, with fresh temporary profiles.

| Check | Before | After |
| --- | --- | --- |
| Unit tests | 97 passed | 97 passed |
| Suite, Chrome 159.0.8154.112 | 69 passed, 3 failed (popup layout), 233 s | 79 passed, 0 failed, 70 s |
| Suite, Firefox 162.0 | the popup could not be opened | 75 passed, 0 failed, 159 s |

The number of checks grew because the closing network and storage check now
runs once in every part that runs steps of the suite. No check was removed.

## Not exercised

- Windows, macOS and Firefox for Android with this version of the suite.
- Firefox 162 here is the conda-forge build for Linux. The hosted run uses
  Mozilla's own.
- The signed-in sites. The suite's pages are synthetic.
