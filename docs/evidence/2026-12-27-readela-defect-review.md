# Evidence: a review for defects, and their correction (2026-12-27)

Work unit: the review of version 0.5.1 the owner asked for, under
`docs/project-preflight/defect-review-2026-12-27.json`. Dated evidence, not a
statement of current status. The corrections are on `main` and in no release
yet.

## How the review was made

The whole of `src/` was read against the README, the architecture and the
privacy document, the existing suites were run on the base commit
(`5e2e473`), and a rich right-to-left reply was looked at under Original,
Paper and Night on the synthetic pages of both sites. Each defect below was
reproduced on the base commit before it was changed.

## What was found and corrected

| Defect on the base commit | After |
| --- | --- |
| A long text without spaces held the page still while its words were counted: 4.4 s for 80,000 characters, 1.7 s for 20,000 Chinese characters, each time it was read. | About 3 ms. The time grows with the length only. On 600,000 random texts the counts are the same as before. |
| A reader who scrolled away while Return was bringing the place into view was pulled back to it, by about 750px. | Nothing more is moved once the reader does anything. |
| On a shared or a temporary conversation the popup said that there was nothing to read, while Readela was at work on the page. | It says that Readela is working there. |
| When turning Readela off could not be stored, the popup did not say so. | It says so. |
| In a right-to-left list or table, an item or a cell with left-to-right text only had its signs on the wrong side: "C++" was shown as "++C", ".env" as "env.", "What next?" as "?What next". | The signs keep their order; the marker and the side stay those of the list or the table. |
| A list of names in Latin letters after a right-to-left sentence was set on the left. | It takes the direction of the text it belongs to. A list of sentences in Latin letters still reads left-to-right. |
| A table with right-to-left headings and cells in Latin letters was laid out left-to-right. | Its headings decide. |

Documents corrected: what the privacy document said about a field inside a
response and about the browser's commands (there are three), and two notes in
the code. No permission, address, stored form or message of the popup changed,
and the extension sends nothing, as before.

## What was checked

- Unit tests: 109 passed, 113 with what `main` gained meanwhile. Type check: no
  message.
- End-to-end suite, on Linux, headless, with fresh temporary profiles: Chrome
  159.0.8154.112, 85 passed, 0 failed; Firefox 162.0, 80 passed, 0 failed. In
  the first Firefox run one check of the new step failed because it asked for
  a mark that Firefox does not need; the check now asks where the text stands,
  and the part it is in was run again in both browsers.
- Checks of the suite that press a choice in the popup failed now and then, on
  `main` as well ("Original direction leaves the page's own direction alone": 5
  of 6 runs of its part on its own). The cause is in the suite: the popup is a
  tab there, a message in it came between aiming at a choice and pressing it,
  and the press landed beside the choice. A press that chose nothing is now
  made again; the part then passed 8 of 8 times, and the whole suite in both
  browsers.
- The matched benchmark (DEC-144), Chrome 159.0.8154.112, headless, the build
  of `5e2e473` before and this one after, two runs each, one after another on
  the same machine. Mean of the two runs, in milliseconds of the extension's
  own code:

| Work | ChatGPT before | ChatGPT after | Claude before | Claude after |
| --- | ---: | ---: | ---: | ---: |
| Streaming, 10 s, default | 42.9 | 41.1 | 41.3 | 38.2 |
| Streaming, 10 s, Night and Readela Sans | 50.6 | 43.9 | 47.5 | 44.0 |
| Typing, 8 s, default | 1.8 | 1.6 | 1.9 | 1.6 |
| Changes in the sidebar, 8 s, default | 9.7 | 9.0 | 10.9 | 9.3 |
| Scrolling, 6 s, default | 0 | 0 | 0 | 0 |
| Six changes of conversation, default | 128.1 | 123.1 | 118.2 | 116.2 |
| Six changes of conversation, Night and Readela Sans | 161.1 | 152.0 | 156.5 | 150.7 |
| Ten changes of a setting, default | 1.3 | 5.8 | 1.5 | 6.0 |
| Bookmark, return, update, remove, three times, default | 4.9 | 4.6 | 7.7 | 5.9 |

  The number of calls into the extension's code is the same before and after.
  A change of a setting has about half a millisecond more in the extension's
  own callbacks; all script of the page in that window did not grow (ChatGPT,
  default: 318 ms before, 306 ms after), nor did the time the page was busy
  (683 ms and 669 ms): work moved from one place to another.
- The first form of the correction made a change of conversation 13 to 25%
  dearer in this benchmark. It read the page after writing to it; the reads
  now come first, and the figures above are of the final form.
- The check of the limits on the hosted runner failed twice for one long call,
  each time in another kind of work (60.65 ms while streaming, the same figure
  in two browsers at once; 142 ms in a change of conversation), where no run
  here took more than 23 ms. It measured by the clock, so a pause of the shared
  machine counted. The longest call is now held to the same limits by its
  processor time. With twelve busy processes beside it, a call of 1.04 ms
  took 4.42 ms by the clock; a build made to waste 150 ms in a call shows 151 ms
  of processor time and is still caught.
- At rest for 20 seconds, with the default settings and with Night and Readela
  Sans, on both sites: no call of the extension's code.

## Seen and left as it is

- A list is taken for one of names when its items have fewer than three words
  on average. A list of two-word English instructions after a right-to-left
  sentence is therefore set on the right. The README says so.
- The colour of a quotation's bar that had to be moved to the other side is
  read once. If a site that pins its bar to a physical side changed between
  light and dark, the old colour would stay until the page is read again. To
  be looked at again if it is seen on a real site.
- A web address that is not a link is not isolated from right-to-left text
  around it, as the README says.

## Not exercised

- The signed-in sites. The pages are synthetic.
- The benchmark in Firefox, which offers no trace that the script can read.
- Windows, macOS and Firefox for Android.
