# Evidence: looks, text width and the new popup (2026-12-23)

Work unit: ENT-403, the build of 0.5.0, under
`docs/project-preflight/ent-403-readela-0.5.0-build.json`. Dated evidence, not
a statement of current status. The version number is still 0.4.0: nothing here
is released or submitted.

## What changed

- Four looks in one tap: Original, Comfort, Paper and Night. None changes the
  direction.
- Text width for the text of responses: Original, Narrow, Wide and Full.
- The popup in its new layout, with a sample in English and Persian, the single
  settings under Adjust, the actions for the saved place that can be used now,
  and Help as a view of its own. It says whether Readela is working on the page
  and what helps where it is not, with a button that reloads the tab.
- One page of the extension's own, opened once after the installation.
- More room around the text of a reading surface, and a ribbon as the sign of
  the saved place in the text, as in the site's list.
- No permission, host, or stored form of a saved place changed. The preferences
  hold one new choice, the text width.

## What was checked

- Unit tests: 102 passed. Type check: no message. Build: within the size limits
  (`content.js` 91,371 bytes of 100,000).
- End-to-end suite, on Linux, headless, with fresh temporary profiles and
  synthetic pages. The complete run in Chrome 159.0.8154.112 gave 83 passed and
  1 failed; the failure was in the check itself, which compared the stored
  preferences without the new choice, and it passed once corrected, run on its
  own part. In Firefox 162.0 every part passed, run in several goes and not as
  one run. The hosted checks repeat the whole suite in both browsers on the
  pull request.
- The suite found one defect, now corrected: with the text set wide, a table
  that the site sets wider than its text went 8 pixels past the space there is.
- On signed-in ChatGPT, in the owner's Chrome, without the extension and
  reading sizes only, never text: replies lie 52 pixels or more below the
  reader's own message and 19 pixels above the row of buttons under them, so
  the wider margin of a reading surface (14 pixels above and below) touches
  neither. Tables there were as wide as the text.
- The matched benchmark (DEC-144), Chrome 159.0.8154.112, headless, with the
  build of `1a2a1ca` before and this one after, in the order before, after,
  before, after, text width Original. Mean of the two runs, in milliseconds of
  the extension's own code:

| Work | ChatGPT before | ChatGPT after | Claude before | Claude after |
| --- | ---: | ---: | ---: | ---: |
| Streaming, 10 s, default | 67.7 | 70.0 | 65.5 | 66.7 |
| Streaming, 10 s, Night and Readela Sans | 74.8 | 78.3 | 76.6 | 74.4 |
| Typing, 8 s, default | 3.4 | 3.0 | 3.8 | 3.2 |
| Changes in the sidebar, 8 s, default | 14.8 | 12.2 | 14.9 | 14.1 |
| Scrolling, 6 s, default | 0 | 0 | 0 | 0 |
| Six changes of conversation, default | 143.9 | 155.5 | 142.3 | 130.9 |
| Six changes of conversation, Night and Readela Sans | 186.8 | 211.4 | 194.9 | 148.4 |

- The number of calls into the extension's code is the same before and after in
  every kind of work, on both page shapes and in both settings. Single runs of
  the same build differ by up to half in the changes of conversation, so the
  differences in the last two rows are not a finding. Unit tests ran on the
  same machine during part of the first pair of runs.
- At rest for 20 seconds, with the default settings, with Night and Readela
  Sans, and with a thousand saved places: no call of the extension's code,
  before and after.
- With the text set wide (measured once): no call at rest and none while
  scrolling; six changes of conversation take 156 to 166 ms in 33 calls instead
  of 19, because the space around the text is measured for each conversation.
- `npm run perf:check`: within every limit.
- `npm run store-images` runs with the new popup. Its images were looked at and
  not kept: the store images change with the release.

## Not exercised

- The extension itself on the signed-in sites, in particular the text width on
  Claude.
- The benchmark in Firefox, which offers no trace that the script can read.
- Windows, macOS and Firefox for Android.
- A computer's own screen reader; the names and roles of the controls are
  checked, not how one reads them out.
