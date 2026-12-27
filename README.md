# Readela

**Readela by Amir42** is a small reading-comfort extension that makes long and
multilingual text easier to read within the original page. It supports ChatGPT
(`chatgpt.com`) and Claude (`claude.ai`), in Chrome, Microsoft Edge and Firefox, and from
version 0.4.0 in Firefox for Android (version 142 or newer), on the mobile web
versions of the two sites. From version 0.6.0 it also supports Gemini
(`gemini.google.com`) for readers who switch it on: Readela has no access to that
site until you do and your browser has asked you.

Mixed right-to-left and left-to-right answers often come out with the wrong
paragraph direction: a Persian sentence that starts with an English word is
laid out left-to-right, list markers land on the wrong side and punctuation
jumps to the wrong end. Readela decides the direction of each paragraph from
its whole text and presents it accordingly, without changing the text. Around
that it offers warm reading colours, a packaged reading font for Latin,
Persian and Arabic text, text size, line spacing and text width, and a saved
place for where you stopped.

Install Readela from the
[Chrome Web Store](https://chromewebstore.google.com/detail/readela/bmdgcjmdaliachiboghdeeodlkbjojlf)
or from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/readela/)
(AMO), which also serves Firefox for Android. A page on Microsoft Edge Add-ons is
in preparation; Edge takes the same package as Chrome. The dated evidence under
`docs/evidence/` records which version was submitted to which store and what
each store reported; the managerial system owns the current release status. The
packages in this repository can also be built and loaded for development, as
described below.

## What it does

This describes version 0.5.1. The looks, the text width, the layout of the
popup and its messages are new since 0.5.0; 0.5.1 adds the description of the
extension in Persian and Arabic, for the store pages in those languages.

- **On/off switch.** Off shows the page exactly as the site presents it and
  keeps your settings and saved places.
- **Looks:** Original, Comfort, Paper or Night, in one tap. A look sets
  colours, font, text size and line spacing together and never touches the text
  direction. Everything it sets can be changed on its own under **Adjust**.
- **Every setting has an Original choice** that leaves that part of the page
  as the site shows it.
- **Appearance:** Original, Paper or Night. Warm light or warm dark reading
  colours for the text of responses, whichever theme the site itself is in.
  Your own messages, the site's navigation and controls, and code blocks stay
  as the site shows them. Links, inline code, lists, quotations and tables
  stay distinct; primary text is held at a contrast ratio of 10:1 or better.
- **Font:** Original or Readela Sans. Readela Sans shows Latin text in Inter
  and Persian and Arabic in Vazirmatn, both packaged with the extension, with
  their own italic and bold; other scripts use your device's sans-serif
  fonts.
- **Text size** (up to 140%) and **line spacing** (1.5, 1.75 or 2.0).
- **Text width:** Original, Narrow, Wide or Full, for the text of responses.
  Wide and Full use the free space on both sides of the site's column and
  never reach under a sidebar or past the window.
- **Text direction:** Original, Auto, RTL or LTR. Auto is the default:
  paragraphs, headings, lists, quotations and tables read right-to-left when
  at least 40% of their words are in a right-to-left script, whatever the
  first word is. A sentence with fewer still reads right-to-left when it is
  a right-to-left sentence full of terms in Latin letters: when its own words
  stand first, or last and in between. Lists and tables are decided as a
  unit, so markers, indentation and column order agree with the text. In a
  right-to-left answer a list of names in Latin letters stays on the right,
  a table with right-to-left headings reads from the right, and a name such
  as "C++" keeps its signs in order.
- **My place** (called a bookmark up to version 0.4.0): one place per
  conversation, kept on this device. **Save my place** takes the first
  paragraph of a response that begins in view, below the site's header, or the
  paragraph you selected text in. **Return to my place** goes back to it, also
  when the site has not loaded that part of the conversation yet, and never to
  a look-alike paragraph somewhere else: if the place cannot be found for
  certain, nothing moves, the popup says so, and the place stays saved. Help
  shows how many conversations have a place, and each of them gets a small
  ribbon in the site's own list. Up to 1000 conversations can have one; none is
  ever removed to make room.
- **Says what it is doing.** The popup says whether Readela is working on the
  page. Where it is not, it says why and what helps, such as reloading a
  conversation that was open before you installed it.
- **On or off for each site** (from version 0.6.0). ChatGPT, Claude and Gemini each
  have a small switch in the popup, beside the main one that turns Readela off
  everywhere. Gemini starts off; switching it on makes your browser ask you
  once, and switching it off gives the access back.
- **Shortcuts, if you want them.** Saving, returning and removing are also
  commands of the browser's. None has a key until you give it one in your
  browser's shortcut settings, which Help in the popup opens. Readela ships no
  default key.
- **Light enough to leave on.** Off, Readela does nothing in the page. On, a
  settled page runs nothing either (in Firefox before version 147, one
  comparison a second while it is in view); see the measurements in the
  dated evidence.
- **Remembers your choices** on this device, for all the sites.

Code blocks, inline code, mathematics and web addresses stay left-to-right and
keep their own font. The message composer and other editable fields are never
touched. The underlying text, selection and copying are unchanged.

## What has been checked

Version 0.5.0 passed the automated checks in Chrome 159 and Firefox 162 on
Linux, on synthetic pages. On 2026-12-23 the owner tried its build and reported
that everything is good; that is a report, not part of the automated evidence.
The dated evidence says exactly what ran.

Gemini and the switch for each site, which come with version 0.6.0, are checked in
[their own evidence](docs/evidence/2026-12-27-readela-gemini.md), with what has not
been tried on the real site.

Version 0.5.1 passed the same automated checks in Microsoft Edge 159 on Linux on
2026-12-27, with the package released for Chrome. It has not been tried on a
signed-in conversation in Edge.

Automated checks of version 0.3.0, in Chrome 154.0.8037.98 and Firefox 157.0
on Windows 11:

| | ChatGPT | Claude |
| --- | --- | --- |
| Synthetic conversation page: direction for Persian, Arabic, Hebrew, English, mixed | passed in both browsers | passed in both browsers (Persian, English, mixed) |
| Synthetic conversation page: Paper and Night (who owns what, code blocks, links, lists, quotations, tables), Readela Sans | passed in both browsers, page light and dark | passed in both browsers (light and dark in Chrome, light in Firefox) |
| Synthetic conversation page: bookmark (identical paragraphs, routes, reload, browser restart, failed save, total, bookmark in the list of both sites, limit of 1000, the browser's three commands) | passed in both browsers (failed save: Chrome), including a long conversation laid out from its end that loads its earlier part a few turns at a time | passed in both browsers, including a long conversation of which only the part near the viewport is in the document, under a header that lies over the text |
| Synthetic reply made of the site's own components (cards, a grid of figures, charts that are images, a poll, a quotation, a table): what is text and what stays the site's, under Paper and Night; figures in place under Original, Auto, RTL and LTR | passed in both browsers (light and dark in Chrome, light in Firefox) | not applicable: the site marks what is not text itself |
| Real start page, signed out, nothing sent | content script ran, nothing disturbed (a bot check in headless Chrome) | content script ran, nothing disturbed (sign-in page in Firefox, a bot check in headless Chrome) |
| What a page costs: idle, streaming, typing, navigating, a long run (Chrome, traced; Firefox, by process) | measured on a synthetic conversation sized after the site | the same |
| Real signed-in conversation | page structure read four times, without the text, to shape the adapters and the checks; the 0.3.0 extension was not run there by the automated checks | the same |

The owner reported installing builds of 0.3.0 in their own Chrome and using
them on real ChatGPT and Claude conversations: the popup, the shortcuts they
assigned and everyday bookmarking worked as intended. Those are reports, not
part of the automated evidence. Return in a very old conversation whose
earlier part the site had not loaded yet was checked on the synthetic pages
only.

Version 0.4.0 adds Firefox for Android. On 2026-10-31 the owner ran a build of
it in Firefox for Android 159.0 on a Samsung phone (Android 14), on signed-in
ChatGPT and Claude conversations: every setting and Save place, Return and
Remove from the popup worked. That check was manual; the automated suite runs
in desktop browsers only. Pages of claude.ai that are not conversations, such
as those under `/code/`, are not supported on any platform.

The minimum browser versions declared in the manifests (Chrome 121, Firefox
140) have not been exercised. The exact cases, method and limits are in the
dated evidence, newest first; a later file supersedes an earlier one where
they differ:

- [docs/evidence/2026-12-27-readela-defect-review.md](docs/evidence/2026-12-27-readela-defect-review.md)
  (seven defects found in a review of 0.5.1, corrected after it)
- [docs/evidence/2026-12-27-readela-microsoft-edge.md](docs/evidence/2026-12-27-readela-microsoft-edge.md)
  (Microsoft Edge: the released package in it, and its listing)
- [docs/evidence/2026-12-26-readela-0.5.1-release.md](docs/evidence/2026-12-26-readela-0.5.1-release.md)
  (0.5.1: the store pages in Persian and Arabic)
- [docs/evidence/2026-12-23-readela-0.5.0-release.md](docs/evidence/2026-12-23-readela-0.5.0-release.md)
  (the release of 0.5.0: the store text and images, the packages and the stores)
- [docs/evidence/2026-12-23-readela-looks-and-text-width.md](docs/evidence/2026-12-23-readela-looks-and-text-width.md)
  (the looks, text width, the new popup and the page after install)
- [docs/evidence/2026-12-23-readela-page-parts.md](docs/evidence/2026-12-23-readela-page-parts.md)
  (the page component divided into parts, with no change of behaviour)
- [docs/evidence/2026-10-31-readela-firefox-for-android.md](docs/evidence/2026-10-31-readela-firefox-for-android.md)
  (Firefox for Android: the change, the checks on the owner's computer and
  the check on a phone)
- [docs/evidence/2026-10-13-readela-0.3.0-release.md](docs/evidence/2026-10-13-readela-0.3.0-release.md)
  (the release: the privacy wording, the integration, the packages of the
  frozen commit and what each store reported)
- [docs/evidence/2026-10-13-readela-0.3.0-release-preparation.md](docs/evidence/2026-10-13-readela-0.3.0-release-preparation.md)
  (the store images, the documents and the candidate packages)
- [docs/evidence/2026-10-13-readela-0.3.0-popup-polish.md](docs/evidence/2026-10-13-readela-0.3.0-popup-polish.md)
- [docs/evidence/2026-10-13-readela-0.3.0-popup-final-design.md](docs/evidence/2026-10-13-readela-0.3.0-popup-final-design.md)
- [docs/evidence/2026-10-13-readela-0.3.0-popup-and-unloaded-history.md](docs/evidence/2026-10-13-readela-0.3.0-popup-and-unloaded-history.md)
- [docs/evidence/2026-10-13-readela-0.3.0-correction-5.md](docs/evidence/2026-10-13-readela-0.3.0-correction-5.md)
  (the fifth correction, the fonts and the hour-long memory comparison)
- [docs/evidence/2026-10-12-readela-0.3.0-performance-baseline.md](docs/evidence/2026-10-12-readela-0.3.0-performance-baseline.md)
- [docs/evidence/2026-10-11-readela-0.3.0-correction-4.md](docs/evidence/2026-10-11-readela-0.3.0-correction-4.md)
- [docs/evidence/2026-10-11-readela-0.3.0-correction-3.md](docs/evidence/2026-10-11-readela-0.3.0-correction-3.md)
  (the third correction and the first performance measurements)
- [docs/evidence/2026-10-10-readela-0.3.0-correction-2.md](docs/evidence/2026-10-10-readela-0.3.0-correction-2.md)
- [docs/evidence/2026-10-10-readela-0.3.0-correction.md](docs/evidence/2026-10-10-readela-0.3.0-correction.md)
- [docs/evidence/2026-10-10-readela-0.3.0-implementation.md](docs/evidence/2026-10-10-readela-0.3.0-implementation.md)
  (the first 0.3.0 implementation; superseded by the correction where they differ)
- [docs/evidence/2026-10-02-claude-support.md](docs/evidence/2026-10-02-claude-support.md)
- [docs/evidence/2026-10-02-first-evaluation-build.md](docs/evidence/2026-10-02-first-evaluation-build.md)

## Try it

Requirements: Node.js 22.15 or newer.

```sh
npm ci
npm run package
```

This writes two loadable directories and two archives:

```
dist/chrome/                              dist/packages/readela-0.5.1-chrome.zip
dist/firefox/                             dist/packages/readela-0.5.1-firefox.zip
```

### Chrome: load unpacked (development install)

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `dist/chrome` directory.

Chrome loads a directory, not the archive; unzip the archive first if you
received only that. This is not a Chrome Web Store installation. If the store
version of Readela is installed in the same profile, turn it off on that page
while the unpacked one is on: two copies would both mark the same page.

### Microsoft Edge: load unpacked (development install)

The same directory works in Edge: open `edge://extensions`, turn on **Developer
mode**, choose **Load unpacked** and select `dist/chrome`.

### Firefox: temporary add-on (development install)

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…**.
3. Select `dist/firefox/manifest.json` or the Firefox archive.

Firefox removes a temporary add-on when it restarts. The archive is **not
signed**; release versions of Firefox will not install it permanently.

### Firefox for Android (development install)

A phone runs the same Firefox package. With the phone connected to a
computer by USB, USB debugging on in the phone's developer options and
**Remote debugging via USB** on in Firefox's settings on the phone:

```sh
adb devices                                   # note the device id
npx web-ext run --target=firefox-android --android-device=<device id> --source-dir=dist/firefox
```

Firefox on the phone opens with Readela installed until it is closed.
`web-ext` and `adb` are not dependencies of the project.

### Use

Open a conversation on `chatgpt.com` or `claude.ai` (for `gemini.google.com`,
switch Gemini on in the popup first) and use the Readela toolbar button to pick a look, to change any setting under Adjust, to save your
place or return to it, and to switch Readela off, everywhere or for one site. A page for picking a look
opens once after install. Reload a conversation that was already open.

### Manual check on a real conversation

On each site:

1. Ask for an answer in Persian, Arabic or Hebrew that includes English terms,
   a bulleted and a numbered list, a quotation, a code block and a formula.
2. While it streams and afterwards: paragraphs and headings that start with an
   English word read right-to-left; list markers sit on the right; code and
   the formula stay left-to-right.
3. Your own message and the composer behave as before while you type.
4. Choose Paper, then Night: only the text of responses changes colour; your
   own messages, code blocks, the composer and the site's controls stay as the
   site shows them, and no corner of another colour shows around a code block.
5. Choose Wide, then Full, then Narrow under Text width, with a table and a
   code block in the reply and with the sidebar open and closed: the text stays
   centred, nothing is cut off and the composer does not move.
6. Save your place, scroll far away, choose Return to my place; reload and do it again;
   close and reopen the browser and do it again. Try it in a long
   conversation, from above and from below the place, and on a sentence that
   occurs more than once. Look for the ribbon beside the conversation in
   the site's list, on each site. Give the three commands a key each
   in the browser's shortcut settings and use them without the popup.
7. Switch Readela off: the page returns to the site's own presentation.
8. Open another conversation: the new one is handled without a reload.
9. Switch one site off in the popup: that site returns to its own presentation
   and the others go on. For Gemini, switching off and on again makes the
   browser ask again or, where it remembers your answer, gives the access back
   at once.

## Privacy and permissions

Readela processes conversation text locally in your browser. The extension
has no backend, does not transmit conversation content, uses no analytics or
tracking, loads no remote code or fonts, and stores only your preferences and
your saved places, on your device. A saved place holds one-way fingerprints and a
few small numbers, never your text, a title or the address of the
conversation. That is matching information kept on your device, not
encryption.

This is about Readela. ChatGPT, Claude and Gemini send and receive your conversations
on their own servers, under their own privacy policies, whether Readela is
installed or not; Readela takes no part in that and does not change it.

| Permission | Reason |
| --- | --- |
| Access to `chatgpt.com` and `claude.ai` | Read the conversation text to decide direction, find your place and mark blocks for presentation. |
| Access to `gemini.google.com`, optional | The same, on Gemini, only after you switch it on and your browser has asked you. Never given at installation or by an update. |
| `scripting` | Start Readela on Gemini after you allowed it. It gives access to no site by itself and causes no warning. |
| `storage` | Remember preferences and saved places locally. |

Readela also declares three commands to the browser (save your place,
return to it, remove it), none of which has a keyboard shortcut unless you
assign one, and a background component of one small file that passes a
command to the page and writes your saved places to the browser's storage, one
change at a time, so that two tabs cannot overwrite one another. It also opens
one page of the extension's own, once, after you install it, and tells the
browser which files to run on Gemini once you have allowed that.

Three font files, Inter (upright and italic) and Vazirmatn, are packaged with
the extension and made available to those three sites so their pages can display
them. Both fonts are distributed under the SIL Open Font License 1.1; the
licences are in every package next to the fonts, and
[src/fonts/README.md](src/fonts/README.md) records their sources, versions
and digests.

Privacy policy: [docs/privacy-policy.md](docs/privacy-policy.md), and
[docs/privacy-policy-edge.md](docs/privacy-policy-edge.md) for Microsoft Edge. Technical
controls and how they are verified:
[docs/privacy-and-permissions.md](docs/privacy-and-permissions.md).

## Limitations

- Only `chatgpt.com`, `claude.ai` and, once you switch it on, `gemini.google.com`
  are supported. Safari is a planned future
  platform and is not supported.
- The automatic decision is a word-share rule. A paragraph split almost evenly
  between scripts can be judged differently from how you read it; use the
  override.
- RTL and LTR apply to all prose in the conversation, not to a single
  message, and preferences are shared by all the sites; only on or off is set
  for each site.
- Paper and Night colour the text of responses, where Readela recognises it.
  Your own messages, the composer and the site's controls keep the site's
  colours, and so does a response in a layout Readela does not recognise. A
  code block, and anything else in a response that is not text (a card, a
  grid of figures, a chart or diagram, a poll, a row of options), stays as
  the site made it, whole, on the site's own background: under a theme
  opposite to the site's it stands out as a block of the site's colour.
  Readela does not recolour such a part and gives nothing inside it a
  direction, a font or a size. Colours the site gave to individual words are
  replaced by the theme's colours for text, links and secondary text.
- Text inside a card, a poll or another part of a response that the site lays
  out itself is not reading text to Readela: it is not given a direction, a
  font or a size, and a place cannot be saved in it; Save my place takes the
  nearest paragraph of the response's own text that begins in view.
- A place can be saved in a response, not in your own message. It is found
  again only in the response it was saved in. If that response was
  regenerated or removed, or the paragraph and its neighbours were rewritten,
  the place is reported as not found and stays saved until you clear or
  replace it. A paragraph that has an identical twin right beside it with the
  same neighbours cannot be saved.
- Return looks for a place that is not on the page for at most about thirty
  seconds, and stops as soon as you scroll, click or type. In a very long
  conversation, or on a slow connection, that may not be enough; choose
  Return again (what the site loaded meanwhile stays loaded), or scroll
  nearer first.
- Saving without a selection takes the first paragraph that begins in
  view. When one long paragraph fills the screen it takes that one. To choose
  exactly, select some text in the paragraph.
- The commands have no key until you assign one, and each browser keeps its
  own. Given by key, a command shows no message when it
  cannot do what was asked (nothing to save, no place to return to); the
  popup does.
- There is no button for your place in the page itself. Readela adds no
  element to a site's page; the popup and the commands are the two ways.
- The ribbon in the site's list appears on rows the adapter recognises.
  Other lists of conversations (search results, project pages) are not
  marked. On Claude, most rows do not say which conversation they open, so a
  row is recognised once its conversation has been shown with the sidebar in
  view; a place saved by an earlier build shows there after you open that
  conversation again.
- Your place is shown visually; a screen reader is told about it in the
  popup, not in the page.
- On Claude, only message content is handled. Right-to-left text there keeps
  the side padding the site gives every text block.
- On Gemini, only the messages and replies of the conversation are handled. A
  document in the panel beside it (Canvas) stays the site's, and the page of a
  shared conversation was not checked.
- On ChatGPT, direction and typography are applied to a reader's own message
  when the site renders it as paragraphs or in the layout the adapter knows;
  other layouts are not.
- A list of short names and a list of short sentences are told apart by the
  number of words alone (fewer than three to an item is a list of names), so a
  list of two-word English instructions after a right-to-left sentence is set
  on the right.
- A web address that is not a link is not isolated from surrounding
  right-to-left text.
- Text size scales whole blocks, including code inside them.
- Text width applies to the text of responses in the conversation's own column.
  On a window with no free space beside that column, Wide and Full look the
  same as Original.
- A conversation that was open before you installed Readela has to be reloaded
  once in Chrome. The popup cannot see which site a tab is on, so on any other
  page it says only that there is nothing to read.
- A response that arrives whole is marked as it arrives. A block that is
  streamed in is marked within about a tenth of a second; it can show the
  site's own direction for that moment.
- The popup is in English.
- Firefox for Android has no keyboard commands: there saving, returning and
  removing are in the popup only, and the popup says nothing about shortcuts.
  Chrome for Android does not run extensions, so Readela cannot run there.

## Development

```sh
npm test                 # core rules, stylesheet and site contract
npm run types            # types of the source, read from its comments
npm run build            # dist/chrome and dist/firefox; fails past the size limits
npm run package          # build + archives in dist/packages
npm run source-package   # source archive of the current commit, for review
npm run store-images     # store listing images from the built extension
npm run browsers:firefox # one-time: download Firefox for the tests into .cache/
npm run test:e2e         # real Chrome and Firefox, temporary profiles
                         # (add -- --browser edge for Microsoft Edge)
                         # (add -- --browser firefox --without-navigation for the path Firefox 140-146 take)
npm run perf -- idle     # what a page costs, measured in Chrome (see test/perf/run.mjs)
npm run perf:check       # fails when the extension takes more than its limits
```

`npm run test:e2e` uses the installed Chrome (or `READELA_CHROME`) and the
Firefox in `.cache/` (or `READELA_FIREFOX`); with `--browser edge`, the installed
Microsoft Edge (or `READELA_EDGE`). It never uses an existing browser
profile. Add `-- --live` to also open the real signed-out start pages; nothing
is typed or sent there.

The suite is divided into parts that run at the same time, each in a browser of
its own. `npm run test:e2e -- --browser chrome --part popup` runs one of them;
`--part popup,claude` runs two and `--jobs 2` sets how many run at once. The
parts are listed at the top of `test/e2e/run.mjs`. The unit tests, the type
check, the build, the limits and the suite in the three browsers also run on GitHub
for every pull request
(`.github/workflows/tests.yml`).

### Reproducing the store packages

The packages submitted to the stores are built from a tagged commit with the
commands above; nothing is minified and no step is manual. To reproduce one:

```sh
npm ci            # installs exactly the versions in package-lock.json
npm run package   # dist/chrome, dist/firefox and dist/packages/*.zip
```

- Requires Node.js 22.15 or newer and the npm that ships with it. The
  packages were built on Windows 11 with Node.js 22.23.1 and rebuilt
  byte-for-byte with Node.js 20.20.2; the bundler output does not depend on
  the operating system.
- `dist/firefox/` is the content of the Firefox package and `dist/chrome/`
  the content of the Chrome package, which Microsoft Edge takes as well; they differ in `manifest.json` and in
  how `content.css` names the packaged fonts. Each has 24 files.
- The archives are written by `scripts/lib/zip.mjs` with sorted entries and a
  fixed timestamp, so the same files give the same archive bytes. If an
  archive differs, compare the extracted files: they are what the browser
  installs. Archive bytes can differ between zlib versions while the files are
  identical.
- `npm run source-package` writes `dist/packages/readela-<version>-source.zip`,
  the tracked tree of the current commit, for the Firefox Add-ons source
  review. Its bytes name the commit, so the same tree at another commit gives
  another archive with the same files. The script runs `git archive` in the
  UTC time zone, because a zip entry stores local time; without it a machine
  in another zone gives the same files with other timestamps.
- `npm run store-images` regenerates `docs/store-images/` from the built
  extension and the synthetic pages written for the listing
  (`scripts/lib/store-pages.mjs`); what the images are and are not is in
  [docs/store-listing.md](docs/store-listing.md).

Layout: `src/core` (portable rules), `src/page` (page integration and one
adapter per site), `src/browser` (extension APIs), `src/ui` (popup and first
page). See
[docs/architecture.md](docs/architecture.md) and
[docs/product-brief.md](docs/product-brief.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Amir.

## Project governance

Preflight records are under `docs/project-preflight/`; dated verification
evidence is under `docs/evidence/`.
