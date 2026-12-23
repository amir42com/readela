# Evidence: type check, limits and a plan for a bad release (2026-12-23)

Work unit: ENT-396, the foundation work before 0.5.0, second phase, under
`docs/project-preflight/ent-396-foundation-before-0.5.0.json`. Dated evidence,
not a statement of current status.

## What changed

- **Type check.** `npm run types` reads the types from the comments in `src/`.
  The source stays plain JavaScript. It reported 132 messages at first and
  reports none now. All were gaps in the descriptions; none was a fault.
- **Unused code.** `addCounts` in `src/core/script.js` had no caller and is gone.
- **Size limits.** The build fails when a packaged script or the stylesheet
  passes its limit (`SIZE_LIMITS` in `scripts/build.mjs`).
- **Cost limits.** `npm run perf:check` fails when the extension's own code takes
  more than its limits in a page that is streamed to, typed in, scrolled,
  navigated, bookmarked and left alone (`LIMITS` in `test/perf/run.mjs`).
- **A bad release.** `docs/release-recovery.md`, from the stores' own pages read on
  this day. Both stores can publish the version before the current one again.
- **Hosted checks.** All of these run for every pull request.

## What was checked

- Type check: no message, with TypeScript 7.1.2.
- Unit tests: 97 passed.
- **The packaged code is the same.** The scripts built before and after the type
  descriptions were compared with comments and spacing removed: the six files
  (page, background and popup, for both browsers) are identical. The built files
  themselves differ in those comments only.
- Limits, on Linux with Chrome 159.0.8154.112, headless, on both page shapes,
  with the default settings and with Night and Readela Sans:

| Work | Most measured, in all | Limit | Longest call | Limit |
| --- | ---: | ---: | ---: | ---: |
| Streaming, 10 s | 87 ms | 400 ms | 1.7 ms | 25 ms |
| Typing, 8 s | 3 ms | 40 ms | 0.1 ms | 10 ms |
| Changes in the sidebar, 8 s | 18 ms | 100 ms | 0.6 ms | 15 ms |
| Scrolling, 6 s | 0 ms | 20 ms | 0 ms | 10 ms |
| Six changes of conversation | 217 ms | 1,000 ms | 28.5 ms | 130 ms |
| Ten changes of a setting | 4 ms | 60 ms | 0.8 ms | 15 ms |
| Bookmark, return, update, remove, three times | 10 ms | 100 ms | 0.8 ms | 15 ms |

## Not exercised

- A rollback in either store. The page describes the stores' documented steps.
- The cost limits in Firefox, which offers no trace that the script can read.
