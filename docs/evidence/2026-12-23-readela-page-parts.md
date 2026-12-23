# Evidence: the page component in its parts (2026-12-23)

Work unit: ENT-396, the foundation work before 0.5.0, third phase, under
`docs/project-preflight/ent-396-foundation-before-0.5.0.json`. Dated evidence,
not a statement of current status.

## What changed

`src/page/reader.js` held 1,974 lines. It is divided along the sections it
already had: what the parts share (`page.js`), the reading surface
(`surface.js`), the blocks of text (`blocks.js`), the saved place
(`places.js`), the search for a place that is not loaded (`search.js`) and the
rows of the site's lists (`rows.js`). `reader.js` keeps the order of the work
and what it reacts to, in 579 lines. `docs/architecture.md` names the parts.

The behaviour is meant to be the same: no permission, stored form, attribute,
style rule or message of the popup changed.

## What was checked

- Unit tests: 97 passed. Type check: no message.
- End-to-end suite, on Linux, headless, with fresh temporary profiles: Chrome
  159.0.8154.112, 79 passed, 0 failed; Firefox 162.0, 75 passed, 0 failed.
- The matched benchmark (DEC-144), Chrome 159.0.8154.112, headless, with the
  build of `36da46e` before and this one after, in the order before, after,
  after, before, two rounds each. Mean of the two runs, in milliseconds of the
  extension's own code:

| Work | ChatGPT before | ChatGPT after | Claude before | Claude after |
| --- | ---: | ---: | ---: | ---: |
| Streaming, 10 s, default | 79.4 | 75.5 | 72.9 | 73.6 |
| Streaming, 10 s, Night and Readela Sans | 84.7 | 81.8 | 70.9 | 72.2 |
| Typing, 8 s, default | 2.9 | 3.3 | 3.1 | 3.1 |
| Changes in the sidebar, 8 s, default | 13.0 | 13.9 | 13.8 | 14.9 |
| Scrolling, 6 s, default | 0 | 0 | 0 | 0 |
| Six changes of conversation, default | 129.0 | 118.8 | 119.6 | 110.7 |
| Six changes of conversation, Night and Readela Sans | 151.5 | 150.4 | 158.7 | 144.5 |

- The number of calls into the extension's code is the same before and after
  in every kind of work, in both sites' page shapes and both settings; only
  the first seconds of rest after the work differ, by at most one call.
- At rest for 20 seconds, twice, with the default settings, with Night and
  Readela Sans, and with a thousand saved places: no call of the extension's
  code, before and after.

## Not exercised

- The signed-in sites. The pages are synthetic.
- The benchmark in Firefox, which offers no trace that the script can read.
- Windows, macOS and Firefox for Android.
