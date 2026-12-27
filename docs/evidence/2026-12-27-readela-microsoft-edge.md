# Evidence: Readela on Microsoft Edge (2026-12-27)

Work unit: ENT-441, under the light assertion
`docs/project-preflight/ent-441-readela-microsoft-edge.json`.

This file records what was changed, run and observed. It is dated evidence, not
a statement of current status; the managerial system owns release status.
Sections are appended as later stages happen.

## Result

Microsoft Edge takes the released Chrome package of 0.5.1 as it is. Nothing under
`src/` changed, no version was raised and no permission is different. The package
is the asset `readela-0.5.1-chrome.zip` of the release `v0.5.1`, 848,444 bytes,
SHA-256 `191544c17f02be186ded01a1f5705a01fd5add5da4210939c4249c0f297c40aa`. A build
from this branch gave the same bytes.

## What Microsoft asks

Read on 2026-12-27 in Microsoft's documentation (the pages are linked in
`docs/store-listing.md`):

- Chrome's extension APIs and manifest keys are compatible. A manifest must hold no
  `update_url`, and the name and description must not say Chrome. Readela's hold
  neither.
- `storage`, `commands`, `tabs`, `runtime` and `i18n`, which Readela uses, are on the
  list of supported APIs.
- Policy 1.1.2: no reference to other browsers. The shared description names
  browsers in one line, so Edge gets another line there.
- Policy 1.5.2: the privacy policy speaks mainly of Microsoft Edge and says what
  controls the reader has. The shared policy names the other browsers throughout,
  so Edge has `docs/privacy-policy-edge.md`.
- A logo of at least 128x128, 300x300 recommended; screenshots of 1280x800, at most
  six. The images of the listing name no browser and are used as they are.
- Registration costs nothing. Certification takes up to seven business days.

## Checks in Microsoft Edge

In the cloud environment (Ubuntu, Node.js 22.24.0), Microsoft Edge 159.0.4402.72 for
Linux from Microsoft's package repository, checked against the digest of its index;
headless, fresh temporary profiles, synthetic pages:

- `npm run test:e2e -- --browser edge`: 84 passed, 0 failed. This is every check that
  runs in Chrome.
- A run before the suite knew Edge had one failure: it waited for the address
  `chrome://extensions/shortcuts`. Edge opens `edge://extensions/shortcuts` for that
  address. The page was looked at: it shows Readela's three commands, none with a key.
  The suite now expects Edge's address; the extension did not need a change.

`npm test`: 107 passed, 0 failed, with three new checks of the Edge text.
`npm run types`: no error. The standards verifier passed (v0.6.0, exceptions none).

Microsoft Edge is now one of the browsers the end-to-end suite runs in on GitHub.

## Not exercised

- Edge on Windows, and Edge on signed-in ChatGPT and Claude conversations.
- The installation from Microsoft Edge Add-ons, and the dashboard itself: field names
  and limits are those of the documentation, and the list of categories and of
  languages was not seen.
- Edge for Android, which is not claimed.
- The oldest Edge the manifest admits (121).
- The cost of a page was not measured in Edge; it is the same engine and the same
  package as in Chrome.

## Microsoft Edge Add-ons

Not submitted when this was written. The owner has the package, the text and the
images, and submits them.
