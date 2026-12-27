# Evidence: Readela on Gemini, and a switch for each site (2026-12-27)

Work unit: ENT-440, under the Preflight Record
`docs/project-preflight/ent-440-readela-gemini.json` and its amendment of the same
day for the switches.

This file records what was changed, run and observed. It is dated evidence, not
a statement of current status; the managerial system owns release status. No
version is raised: the change is for the version after 0.5.1.

## What changed

- `gemini.google.com` is a third supported site. Access is optional
  (`optional_host_permissions`): nothing is granted at installation or by an
  update, the browser asks when the reader switches Gemini on, and switching it off
  gives the access back.
- One new permission, `scripting`, to register the packaged content script for that
  site. It shows no warning.
- A switch each for ChatGPT, Claude and Gemini in the popup. `readela.preferences`
  gains the field `off`, a list of site names. What is stored of a saved place did
  not change.
- On Gemini every block of a reply has a widest width of its own and the reply has
  none, so text width and text size work through the blocks there.

## What was seen on the real site

On 2026-12-27, in the owner's signed-in Chrome on Windows, the structure of the page
was read in two short conversations. Nothing was typed or sent, and no text of a
conversation was taken down. Confirmed: the elements the adapter names for the
conversation, the reader's message, the reply, the turn and the sidebar rows; the
identifiers in the address and on the turns; the region that scrolls; the width of
708 pixels on each block. Two hooks assumed from public sources were wrong and were
corrected: the rows of the sidebar, and where the width is set.

The width rules were tried on the live page through a temporary stylesheet, removed
again: the text took 576 pixels at Narrow, 960 at Wide and 1136 at Full in that
window, centred, and 708 at Original. A reply there spans the whole region beside the sidebar, so
the ground of Paper and Night does so too; tried the same way, it stays clear of the reader's
message above it and ends at the site's buttons below.

The extension itself was not run on the real site.

## Checks

In the cloud environment (Ubuntu, Node.js 22.24.0): headless, fresh temporary
profiles, synthetic pages, every other request refused and recorded.

| | Result |
| --- | --- |
| `npm test` | 115 passed, 0 failed |
| `npm run types` | no error |
| `npm run test:e2e -- --browser chrome`, Chrome 159.0.8154.112 | 93 passed, 0 failed |
| `npm run test:e2e -- --browser firefox`, Firefox 162.0 | 88 passed, 0 failed |

In the first full run one check failed in both browsers and one more in Chrome, all three
in the suite itself: it still expected `storage` as the only permission, and a set of
preferences without `off`. The expectations were corrected and those parts passed when
run again; the numbers above count them so.

The part `gemini` of the suite serves a page with the structure seen on the real site.
Among its checks: nothing runs there before access is given; after it, direction,
Paper and Night, font, size, each text width, code blocks, tables, the composer
left alone, saving and returning, the ribbon in the list; a site that is switched off is
left as it was while the others go on; switching Gemini off gives the access back.
The suite gives the access through the browser's own settings page, because the
browser's question cannot be answered by a script.

The optional access was also followed once with a separate script in Chrome 159 with the built
package: switched on in the popup, the page reloaded and Readela worked there;
switched off, `permissions.contains` answered no.

An independent review of the pull request found four things. Access taken back in the
browser's own settings left Readela running in a page that was open: it is now let
go at once, and the suite checks that. The button of the first page gave access but
left the switch off if it had been turned off before: corrected and checked. The
content script is now registered again when access is given. And in the synthetic page the ground
of Night touched the reader's message, because the gap there was smaller than the 56
pixels measured on the real site: the synthetic page was corrected.

Access and reading after a restart of the browser are checked in Firefox. Chrome
forgets an extension installed by the test protocol when it closes, so that was not
checked there.

After these corrections and after taking in the defect fixes of the same day (`main` at
1632ea9): `npm test` 120 passed, 0 failed, `npm run types` no error. The full suite in
Chrome, Edge and Firefox and the cost limits run on GitHub for the pull request, and it is
merged only when all of them pass on its last commit.

Firefox gives the manifest's file names back as absolute addresses and refuses those when a
script is registered. The first run there showed it; `access.js` now names them
relative to the extension.

## What a page costs

`test/perf/run.mjs`, the build of `main` at 3ddb8f4 against this change, the same
machine, Chrome 159, ChatGPT and Claude pages, two rounds of each in turn (before,
after, before, after), two windows per case. Milliseconds in the extension's own
code, the lowest and the highest of the four cases (two sites, default and
Night with Readela Sans):

| | Before, round 1 | After, round 1 | Before, round 2 | After, round 2 |
| --- | --- | --- | --- | --- |
| streaming, 10 s | 53.2 to 62.8 | 58.2 to 65.4 | 47.1 to 63.6 | 46.9 to 56.7 |
| typing, 8 s | 2.3 to 2.8 | 2.4 to 2.9 | 2.1 to 2.6 | 2.3 to 2.5 |
| sidebar changing, 8 s | 10.5 to 13.9 | 11.1 to 14.5 | 10.0 to 14.4 | 11.3 to 13.7 |
| scrolling, 6 s | 0 | 0 | 0 | 0 |
| 6 navigations | 132.6 to 193.5 | 178.9 to 213.4 | 145.9 to 215.7 | 141.7 to 193.3 |
| 10 changes of a setting | 1.5 to 2.9 | 1.9 to 3.1 | 2.0 to 4.6 | 1.6 to 2.7 |
| save, return, move, remove, 3 times | 5.6 to 10.1 | 7.2 to 7.7 | 7.0 to 8.5 | 6.5 to 9.7 |
| back to idle, 5 s | 0.3 to 0.5 | 0.2 to 0.7 | 0.3 to 1.6 | 0.3 to 1.6 |

In the first round after the change the whole browser was slower, scrolling
included, where the extension runs nothing: other commands ran on the machine now and then.
In the second round before and after do not differ. Memory after the work: 1.9 MB
of script heap, the same number of nodes and listeners. Every case is
within the limits of `npm run perf:check`. A settled page, 20 seconds watched
twice, on and off: no call into the extension's code, before and after.

Gemini has no page of its own in the benchmark. The reader follows it with the same
code as the others.

## Gate before the merge

Evaluated on 2026-12-27 for ENT-440: PASS, on the condition above. The review was made by a
session that did not write the change; its one blocking finding is corrected. The
change stays within the scope of the record and its amendment: one optional host,
`scripting`, one more preference field. No exception, no version, no release.

## Not exercised

- The extension on a real signed-in Gemini conversation, and the browser's own
  question for the access on any platform.
- On the real Gemini: code, tables, mathematics and lists (the two conversations had
  none), a reply while it streams, a long conversation that loads its earlier part, a custom
  assistant, a shared conversation, the panel beside a conversation. Under a reading
  theme opposite to the site's, the row of controls under a table keeps the site's
  ground and shows as a strip; how wide it is there was not seen.
- Gemini after a restart of Chrome or Edge.
- Gemini in Firefox for Android, and in Microsoft Edge outside the automated suite.
- An update from the published version in a store; that it asks for nothing follows
  from the browsers' documentation of optional host permissions and `scripting`.
- The oldest versions the manifests admit.
