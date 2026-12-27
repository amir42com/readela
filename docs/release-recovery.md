# When a release turns out to be bad

One page for the day a published version breaks reading, loses bookmarks or
slows a site down. Every store step is the owner's own. The store rules below
were read on 2026-12-23; read the linked pages again before acting.

## 1. Decide

| What happened | What to do |
| --- | --- |
| Wrong marks, broken text, lost bookmarks, a slow or frozen page | Roll back now, then fix |
| A site changed its page and a part of Readela stopped working | Do not roll back: the older version has the same problem. Fix and publish |
| A small fault with a way around it | Fix and publish as usual |

Readers can switch Readela off in the popup at once. Say so in a reply to a
review or a report.

## 2. Roll back

The Chrome Web Store and Firefox Add-ons publish the version **before** the
current one again, under a new, higher version number. If 0.5.1 is bad, the rollback carries the files of
0.5.0 and the number 0.5.2. No older version can be chosen.

- **Chrome Web Store:** Developer Dashboard, the item, Build, Package, "Roll
  back to previous version"; give the new number and a reason. There is no
  review, and it is live within minutes. Submissions that wait for review are
  discarded. ([Chrome's page](https://developer.chrome.com/docs/webstore/rollback))
- **Firefox Add-ons:** Developer Hub, the add-on, Status & Versions, "Rollback
  to a previous version"; give the new number and check the release note. An
  email says when it is done. Versions that wait for approval are cancelled.
  ([Mozilla's page](https://extensionworkshop.com/documentation/publish/version-rollback/))

- **Microsoft Edge Add-ons:** its documentation (read on 2026-12-27) names no
  rollback. Build the older version from its tag with the new number in
  `package.json` and submit it as an update: Partner Center, the extension,
  Packages. It goes through certification, up to seven business days.
  "Unpublish" on the overview stops new installs; readers who have Readela keep
  it.
  ([Microsoft's page](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/update-extension))

Use the same new number in every store. Browsers look for updates by
themselves, in Firefox within a day by default.

A second rollback in Chrome returns to the bad version. Do not press it twice.

## 3. After the rollback

1. The number the rollback used is taken. The next release is higher than it:
   after 0.5.1, the fix is 0.5.2.
2. Reproduce the fault as a failing test, fix it, and release from a tagged
   commit as usual.
3. Record it in a dated file under `docs/evidence/`: what broke, what each
   store shows, which number carries which files.

## What each release has to keep true

A rollback puts older code on newer stored data, so before each release:

- **Bookmarks:** the older version reads `readela.marks` only at the format
  version it knows, and takes any other for no bookmarks. A release that raises
  `MARKS_VERSION` therefore loses bookmarks on a rollback. Do not raise it
  together with other changes, and say so in the release evidence.
- **Preferences:** fields are read one by one. An unknown field or choice falls
  back to its default, so new settings may be added; the meaning of an
  existing stored choice must not change.
- **Permissions:** a release that asks for a new permission is published on its
  own, so that going back from it takes nothing else away.
