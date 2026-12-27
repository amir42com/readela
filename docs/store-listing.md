# Store listing kit: Readela 0.5.1

One source for everything entered into the Chrome Web Store, Firefox Add-ons
(AMO) and Microsoft Edge Add-ons dashboards. Every statement here must stay true of the packaged
extension; when the product changes, this file, the privacy policy and the
manifest change in the same release.

This kit describes version 0.5.1, which adds store pages in Persian and Arabic
and changes nothing else. It is the copy to enter when that version is
submitted; which version and copy each store carries is recorded in the dated
evidence under `docs/evidence/`. Entering it is a publication step: it needs
the publication Gate of that stage and the owner's authorization, and nothing
in this file grants either.

Text in a block below is pasted as it stands. Dashboard labels are given as
the stores' own documentation names them; a dashboard can be relabelled
without notice, so a label is matched by what it asks for.

## Shared product truth

| | |
| --- | --- |
| Name as shown | Readela, up to 0.5.1. From the next version, the Store title below |
| Version | 0.5.1. It is submitted to the Chrome Web Store only: Firefox Add-ons takes the text of a page without a new version, so 0.5.0 stays the version there. Microsoft Edge Add-ons starts with it |
| Publisher / developer | Amir42 |
| Author | Amir |
| Homepage | https://amir42.com |
| Source code | https://github.com/amir42com/readela |
| Support | https://github.com/amir42com/readela/issues · hello@amir42.com |
| Privacy policy | https://github.com/amir42com/readela/blob/main/docs/privacy-policy.md; for Microsoft Edge https://github.com/amir42com/readela/blob/main/docs/privacy-policy-edge.md |
| License | MIT |
| Supported sites | chatgpt.com, claude.ai. From the next version also gemini.google.com, where the reader allows it |
| Supported browsers | Chrome 121 or newer; Microsoft Edge 121 or newer, with the Chrome package; Firefox 140 or newer (desktop); Firefox for Android 142 or newer (from 0.4.0) |
| Permissions | `storage`; content script on `https://chatgpt.com/*` and `https://claude.ai/*`. The same since 0.2.1: the update asks the reader for nothing new. The next version adds `scripting` and, as an optional host, `https://gemini.google.com/*`; neither shows a warning or a question at the update |
| Background component | one file, `background.js` (a service worker in Chrome, a script that is not kept running in Firefox): passes the three commands to the page, is the one writer of the stored places, and opens the first page once after an install |
| Commands | `bookmark`, `bookmark-return`, `bookmark-remove`; no key suggested, the reader may assign one in the browser. Firefox for Android has no commands; there my place is used from the popup |
| Web-accessible resources | three packaged font files, for those two sites only |
| Third-party assets | Inter (upright and italic) and Vazirmatn fonts, SIL Open Font License 1.1, both licence files in the package |
| Languages | The popup is in English. The store pages are in English, Persian (`fa`) and Arabic (`ar`; Chrome Web Store only, since Firefox Add-ons has no Arabic) |
| Package | 24 files in each browser's package; code not minified |
| Chrome Web Store item | `bmdgcjmdaliachiboghdeeodlkbjojlf` |
| Firefox add-on ID | readela@amir42.com (slug `readela`) |
| Price | Free |

### Store title (from the next version)

The product is called Readela. In a store a new reader does not know the name, so
the title adds what it does; the Persian and Arabic ones begin with what readers
of these languages look for, right-to-left (the owner's decision of 2026-12-27).
Version 0.5.1 is published under the name Readela alone, and nothing here is
entered for it.

The title is the manifest `name`, kept in `src/_locales/<language>/messages.json`.
The Chrome Web Store and Microsoft Edge Add-ons take it from the package. Firefox
Add-ons does not take it for an add-on it already has: there it is typed on the
product page. The limit is 45 characters, the smallest among the stores. The
browser shows the same title in its list of extensions and when it asks to
install; the toolbar button and `short_name` stay Readela.

| Language | Title | Characters |
| --- | --- | --- |
| English | Readela: Easy Reading for AI Chats | 34 |
| Persian | راست‌چین و خوانا: چت هوش مصنوعی با Readela | 42 |
| Arabic | من اليمين إلى اليسار لمحادثات AI مع Readela | 43 |
| Persian, typed on Firefox Add-ons | راست چین و خوانا: چت هوش مصنوعی با Readela | 42 |

### Gemini and the switch for each site (from the next version)

The next version adds Gemini, which the reader switches on, and a switch for each
site. The texts further down still describe 0.5.1 and are what is entered for it.
When the version is raised, each text here replaces its counterpart in this file
(and the summaries in `src/_locales/` as well), and this section goes.

Summaries, in English (129 characters), Persian (121) and Arabic (129):

```text
Make long ChatGPT, Claude and Gemini answers easy to read: calm colours, a clear font, wider text and correct right-to-left text.
```

```text
پاسخ‌های بلند ChatGPT، Claude و Gemini را راحت بخوانید: متن فارسی راست‌چین و درست، فونت خوانا، رنگ‌های آرام و متن پهن‌تر.
```

```text
اقرأ إجابات ChatGPT وClaude وGemini الطويلة براحة: اتجاه صحيح للنص العربي من اليمين إلى اليسار، وخط واضح، وألوان هادئة، ونص أعرض.
```

In the Description, the first line names the three sites, one item is added after
"Turn it off", and the line of the sites and the line of independence change:

| Place | English | Persian | Arabic |
| --- | --- | --- | --- |
| First line | Long answers on ChatGPT, Claude and Gemini, made easy to read. | پاسخ‌های بلند ChatGPT، Claude و Gemini، راحت برای خواندن. | إجابات ChatGPT وClaude وGemini الطويلة، سهلة القراءة. |
| New item | Choose your sites: turn it on or off for ChatGPT, Claude and Gemini separately. | سایت‌ها را خودتان انتخاب کنید: برای ChatGPT، Claude و Gemini جداگانه روشن یا خاموشش کنید. | اختر مواقعك: شغّله أو أوقفه لكل من ChatGPT وClaude وGemini على حدة. |
| Sites, without the browsers | Works on chatgpt.com and claude.ai, and on gemini.google.com once you allow it. | روی chatgpt.com و claude.ai کار می‌کند، و با اجازه شما روی gemini.google.com. | يعمل على chatgpt.com وclaude.ai، وعلى gemini.google.com بعد أن تسمح له بذلك. |
| Independence | Readela is an independent project, not affiliated with OpenAI, Anthropic or Google. | Readela پروژه‌ای مستقل است و به OpenAI، Anthropic یا Google وابسته نیست. | Readela مشروع مستقل، غير تابع لشركة OpenAI أو Anthropic أو Google. |

The text for Firefox Add-ons in Persian takes the same changes, written without the
zero-width non-joiner. The browsers keep a line of their own, one in each
description, so that Microsoft Edge Add-ons can leave it out.

Release notes:

```text
- New: Gemini. Switch it on in the popup; your browser asks you first.
- New: a switch for each site. Turn Readela on or off for ChatGPT, Claude and Gemini separately.
- Nothing changes on ChatGPT and Claude, and the update asks you for nothing.
```

Single purpose: "on chatgpt.com and claude.ai" becomes "on chatgpt.com, claude.ai
and gemini.google.com". Storage: "(on or off," becomes "(on or off, the sites it is
switched off for,". The Host permission text stays and gets a last sentence:

```text
https://gemini.google.com/* is an optional host permission: it is not granted at installation or by an update, and the browser asks the user only when they switch Gemini on in the popup or on the page after install. Switching Gemini off removes the access.
```

`scripting` is a new permission without a warning, and the dashboards ask for its
reason:

```text
Used only to register Readela's own packaged content script for https://gemini.google.com/*, the optional site, because the manifest can name only sites whose access is granted at installation. The browser runs it there only while the user has granted access. No code is injected into any other page and none is remote.
```

For the reviewer, added to the notes (for Microsoft Edge Add-ons as well; they name
no browser):

```text
New: Gemini as an optional site. To test: open the popup, switch Gemini on and accept the browser's question, then open or reload a conversation on gemini.google.com. Switch it off again: the access is removed and the page returns to normal. New permission: scripting, only to register the packaged content script for that optional site.
```

The search term "Gemini reader" would be an eighth for Microsoft Edge Add-ons, which
takes seven; it replaces "reading comfort".

### Short summary (one sentence, 121 characters)

This is the manifest `description`, kept in `src/_locales/en/messages.json`. The
Chrome Web Store takes it from the package (limit 132 characters); on AMO it is entered as the Summary (limit
250).

```text
Make long ChatGPT and Claude answers easy to read: calm colours, a clear font, wider text and correct right-to-left text.
```

### Description

Short on purpose (the owner's request of 2026-12-23): a reader should know in
a few seconds what Readela is. The detail is in the README and the privacy
policy. One paragraph or list item to a line. Both stores take it as plain text; AMO
shows the lines that begin with a hyphen as a list.

```text
Long answers on ChatGPT and Claude, made easy to read.

Readela changes how the text looks, never what it says.

- Pick a look: Comfort, Paper or Night. One tap sets the font, text size, spacing and colours.
- Make it yours: change the text width, size, spacing, font or colours one by one.
- Right-to-left text, done right: Persian, Arabic and Hebrew read in the correct direction, even mixed with English.
- Keep your place: save where you stopped and return with one tap.
- Turn it off and the page is back to normal.

Private

- Everything happens in your browser. No account, no ads, no tracking.
- Readela reads the conversation on the page to do its job. It never sends or keeps it.
- Only your settings and saved places are stored, on your device. A saved place holds none of your text.

Works on chatgpt.com and claude.ai, in Chrome, Firefox and Firefox for Android.

Free and open source: github.com/amir42com/readela

Readela is an independent project, not affiliated with OpenAI or Anthropic.
```

### Core features (short list)

1. Looks in one tap: Comfort, Paper and Night, or Original.
2. Text width, text size, line spacing, font and colours, each on its own.
3. Automatic text direction for each paragraph, list and table, with RTL and
   LTR to choose by hand.
4. My place: one saved place per conversation, kept on the device.
5. Code, mathematics and the site's own components kept as they are; an
   Original choice for every setting; an exact off switch.
6. Local processing in the browser; no network request, tracking or remote
   code.

### Release notes for 0.5.0

Entered on AMO as the version's release notes. The Chrome Web Store has no
field for them. Version 0.5.1 is not submitted there, so it has none.

```text
A new, simpler Readela.

- New: looks. Comfort, Paper or Night in one tap.
- New: text width. Narrow, wide or full.
- New popup with a live sample, and plain messages when something needs your attention.
- Bookmarks are now called "my place". The ones you saved are still there.
- No new permission.
```

The release notes of 0.4.0 are in this file at tag `v0.4.0`.

### Screenshots

Five images of 1280x800 and one tile of 440x280, 24-bit PNG without
transparency, under `docs/store-images/`. They are uploaded in this order;
the first is the one a store shows before the others.

| Order | File | Caption (AMO has a caption field; the Chrome Web Store has none) |
| --- | --- | --- |
| 1 | `01-comfortable-reading.png` | A long answer in the Paper look, beside the Readela popup. |
| 2 | `02-before-and-after.png` | The same answer without Readela and in the Paper look. |
| 3 | `03-night-and-settings.png` | The Night look, with every setting open in the popup. |
| 4 | `04-text-direction.png` | Persian and Arabic without Readela, and with automatic direction. |
| 5 | `05-my-place.png` | A saved place, and one tap to return to it. |
| tile | `promo-small-440x280.png` | not a screenshot: the small promotional tile of the Chrome Web Store. Unchanged since 0.2.0 |

What they are, so that no one takes them for more:

- Every capture inside an image is the built Chrome extension at work (0.5.0
  for the English images, 0.5.1 for the Persian and Arabic ones)
  in a temporary browser profile: the reading colours, the font, the
  direction, the saved place, the ribbons in the list and the popup are
  what the extension rendered. The places were saved with the popup's own
  button. "Without Readela" is the same page with the extension switched off;
  in the image of text direction the other side has the Paper colours and Readela Sans besides
  the automatic direction.
- The pages are synthetic. They were written for the listing
  (`scripts/lib/store-pages.mjs`), carry the structure of the two sites that
  the site adapters look for, and are served at addresses the extension
  matches. They are not the sites, they use no logo or artwork of either, and
  their text is not a conversation anyone had: it says what the README says
  Readela does. Each image says so in its last line.
- The frame around the captures (the heading, one line under it, the labels
  over a comparison) is added by
  `scripts/store-images.mjs`. Nothing is added inside a capture.
- A capture is taken at one and a half device pixels to a CSS pixel, in a
  small window, so that the page's 16-pixel text is 24 pixels in the image.
  The Chrome Web Store shows screenshots at half size; `npm run store-images`
  also writes each at 640x400 and one sheet of all of them to
  `dist/store-images/` for checking that they still read.
- `npm run build` and then `npm run store-images` make them again;
  `npm run store-images -- fa` and `npm run store-images -- ar` make the
  Persian and Arabic ones.

### Persian and Arabic

The Persian and Arabic pages say what the English page says, and add one
sentence: the extension's window is in English. The looks and buttons keep
their English names, because that is what the reader sees in the popup. When
the English text changes, these change with it.

The summary is `src/_locales/<language>/messages.json` in the package. A unit
test holds it to this file and to the limit of 132 characters.

Summary in Persian (113 characters):

```text
پاسخ‌های بلند ChatGPT و Claude را راحت بخوانید: متن فارسی راست‌چین و درست، فونت خوانا، رنگ‌های آرام و متن پهن‌تر.
```

Description in Persian:

```text
پاسخ‌های بلند ChatGPT و Claude، راحت برای خواندن.

Readela ظاهر متن را تغییر می‌دهد، نه محتوای آن را.

- یک ظاهر انتخاب کنید: Comfort، Paper یا Night. با یک کلیک، فونت، اندازه متن، فاصله‌ها و رنگ‌ها تنظیم می‌شوند.
- به سلیقه خودتان تنظیم کنید: پهنای متن، اندازه، فاصله خط‌ها، فونت و رنگ‌ها را جداگانه تغییر دهید.
- متن راست‌چین و درست: فارسی، عربی و عبری در جهت درست خوانده می‌شوند، حتی وقتی با انگلیسی آمیخته‌اند.
- جای خود را نگه دارید: جایی را که خواندن را متوقف کردید ذخیره کنید و با یک کلیک به آن برگردید.
- افزونه را خاموش کنید تا صفحه به حالت عادی برگردد.

حریم خصوصی

- همه‌چیز در مرورگر خودتان انجام می‌شود. بدون حساب کاربری، بدون تبلیغ، بدون ردیابی.
- Readela برای انجام کارش گفت‌وگو را در صفحه می‌خواند. آن را هرگز جایی نمی‌فرستد و نگه نمی‌دارد.
- فقط تنظیمات و جاهای ذخیره‌شده شما، روی دستگاه خودتان، نگه داشته می‌شوند. در جای ذخیره‌شده هیچ بخشی از متن شما نیست.

روی chatgpt.com و claude.ai کار می‌کند، در کروم، فایرفاکس و فایرفاکس اندروید. پنجره تنظیمات افزونه به زبان انگلیسی است.

رایگان و متن‌باز: github.com/amir42com/readela

Readela پروژه‌ای مستقل است و به OpenAI یا Anthropic وابسته نیست.
```

Summary in Arabic (121 characters):

```text
اقرأ إجابات ChatGPT وClaude الطويلة براحة: اتجاه صحيح للنص العربي من اليمين إلى اليسار، وخط واضح، وألوان هادئة، ونص أعرض.
```

Description in Arabic:

```text
إجابات ChatGPT وClaude الطويلة، سهلة القراءة.

يغيّر Readela شكل النص، ولا يغيّر محتواه أبدًا.

- اختر مظهرًا: Comfort أو Paper أو Night. نقرة واحدة تضبط الخط وحجم النص والتباعد والألوان.
- اضبطه كما تحب: غيّر عرض النص أو حجمه أو التباعد أو الخط أو الألوان، كلًّا على حدة.
- نص من اليمين إلى اليسار كما ينبغي: تُقرأ العربية والفارسية والعبرية في الاتجاه الصحيح، حتى عندما تمتزج بالإنجليزية.
- احفظ موضعك: احفظ المكان الذي توقفت عنده وعد إليه بنقرة واحدة.
- أوقف الإضافة فتعود الصفحة إلى شكلها المعتاد.

الخصوصية

- كل شيء يحدث داخل متصفحك. بلا حساب، وبلا إعلانات، وبلا تتبّع.
- يقرأ Readela المحادثة في الصفحة ليؤدي عمله. لا يرسلها ولا يحتفظ بها أبدًا.
- لا يُحفظ سوى إعداداتك ومواضعك المحفوظة، على جهازك. ولا يحتوي الموضع المحفوظ على أي جزء من نصك.

يعمل على chatgpt.com وclaude.ai، في Chrome وFirefox وFirefox لنظام Android. نافذة إعدادات الإضافة باللغة الإنجليزية.

مجاني ومفتوح المصدر: github.com/amir42com/readela

Readela مشروع مستقل، غير تابع لشركة OpenAI أو Anthropic.
```

The images are in `docs/store-images/fa/` and `docs/store-images/ar/`, five of
1280x800 each, uploaded in the order of their numbers. Text direction comes
first: it is what a reader of these languages meets first. Only the Chrome Web
Store takes images for a language. Firefox Add-ons shows one set to everyone,
with a caption in each language.

#### The Persian text for Firefox Add-ons

Firefox Add-ons removes the zero-width non-joiner (U+200C) from saved text, so
the Persian blocks above come out there with words run together. The page
there gets this text, which says the same and is written without that
character. The Chrome Web Store gets the blocks above.

Summary:

```text
پاسخهای بلند ChatGPT و Claude را راحت بخوانید: متن فارسی راست چین و درست، فونت خوانا، رنگهای آرام و متن پهنتر.
```

Description:

```text
پاسخهای بلند ChatGPT و Claude، راحت برای خواندن.

Readela ظاهر متن را تغییر میدهد، نه محتوای آن را.

- یک ظاهر انتخاب کنید: Comfort، Paper یا Night. با یک کلیک، فونت، اندازه متن، فاصله و رنگها تنظیم میشوند.
- به سلیقه خودتان تنظیم کنید: پهنای متن، اندازه، فاصله خطها، فونت و رنگها را جداگانه تغییر دهید.
- متن راست چین و درست: فارسی، عربی و عبری در جهت درست خوانده میشوند، حتی در کنار انگلیسی.
- جای خود را نگه دارید: جایی را که خواندن را متوقف کردید ذخیره کنید و با یک کلیک به آن برگردید.
- افزونه را خاموش کنید تا صفحه به حالت عادی برگردد.

حریم خصوصی

- همه کارها در مرورگر خودتان انجام میشود. بدون حساب کاربری، بدون تبلیغ، بدون ردیابی.
- Readela برای انجام کارش گفتگو را در صفحه میخواند. آن را هرگز جایی نمیفرستد و نگه نمیدارد.
- فقط تنظیمات و جاهای ذخیره شده شما، روی دستگاه خودتان، نگه داشته میشوند. در جای ذخیره شده هیچ بخشی از متن شما نیست.

روی chatgpt.com و claude.ai کار میکند، در کروم، فایرفاکس و فایرفاکس اندروید. پنجره تنظیمات افزونه به زبان انگلیسی است.

رایگان و متن باز: github.com/amir42com/readela

Readela یک پروژه مستقل است و به OpenAI یا Anthropic وابسته نیست.
```

Captions:

| Image on Firefox Add-ons | Caption in Persian |
| --- | --- |
| `01-comfortable-reading.png` | یک پاسخ بلند با ظاهر Paper، کنار پنجره Readela. |
| `02-before-and-after.png` | همان پاسخ، بدون Readela و با ظاهر Paper. |
| `03-night-and-settings.png` | ظاهر Night، با همه تنظیمات در پنجره Readela. |
| `04-text-direction.png` | متن فارسی و عربی بدون Readela، و با جهت خودکار. |
| `05-my-place.png` | یک جای ذخیره شده، و بازگشت به آن با یک کلیک. |

### Permission justification (shared wording)

Storage:

```text
Readela keeps two things in the browser's local extension storage, on the user's device: the reader's settings (on or off, appearance, text direction, font, text size, line spacing, text width) and the reader's saved places (at most 1000, one per conversation). A saved place is a set of 64-bit hash fingerprints and small position numbers; it holds no readable text, title or address. Nothing is synchronised to an account or transmitted.
```

Host permission (the content script on chatgpt.com and claude.ai):

```text
Readela's content script runs on https://chatgpt.com/* and https://claude.ai/* only. It reads the conversation text shown on the page, in memory, to decide the reading direction of each paragraph, to apply the reading colours, font, text size, line spacing and text width the reader chose, and to find the paragraph where the reader saved their place. It reads the address of conversation links in the site's own list only to mark the conversations that have a saved place. It changes the page through attributes of its own, transmits nothing, and requests no other site and no wildcard host.
```

Not permissions, and asked about by neither store, but named here so a
reviewer finds them explained:

- **Web-accessible resources:** `fonts/InterVariable.woff2`,
  `fonts/InterVariable-Italic.woff2` and `fonts/Vazirmatn-NL-wght.woff2` are
  made available to chatgpt.com and claude.ai only, so that their pages can
  display text in Readela Sans. Nothing else is web-accessible.
- **Commands:** three, without a suggested key.
- **Background component:** one file; what it does is under Reviewer notes.

### Reviewer notes (shared wording)

AMO's field for notes to the reviewer takes at most 3,000 characters; these
notes and the source paragraph under Source code submission fit together.

```text
Readela 0.5.1: a content script on https://chatgpt.com/* and https://claude.ai/*, a popup, one page opened once after install and a small background script. No account, server or network access; code not minified. Permissions are unchanged: storage and the two sites.

New in 0.5.1: the manifest description in Persian and Arabic (_locales). No code changed.

New in 0.5.0: looks (presets of the existing settings), a text width setting, a new popup, a button that reloads the active tab when it was open before install (tabs.reload), and welcome/welcome.html, opened by runtime.onInstalled for a new install only. The bookmark is now called "my place"; its stored form is the same.

background.js passes three commands (no suggested key) to the active tab and is the only writer of the saved places. No timer, no request.

Fonts: three unmodified OFL files (Inter 4.1, Vazirmatn 33.003), web-accessible to the two sites only.

How to test:
1. Open a conversation on chatgpt.com or claude.ai (claude.ai needs an account).
2. In the popup pick Comfort, Paper or Night, then open Adjust and change Text width: response text changes; code and site controls do not.
3. Ask for a Persian or Arabic answer with English terms: those paragraphs read right-to-left.
4. Save my place, scroll away, Return to my place.
5. Switch Readela off: the page returns to normal.

Data: text is read in memory only. Storage holds readela.preferences and readela.marks (64-bit hashes and positions; no text, title or address). Only messages from this extension are accepted.
```

## Chrome Web Store

Item `bmdgcjmdaliachiboghdeeodlkbjojlf`, in the Developer Dashboard at
https://chrome.google.com/webstore/devconsole. The dashboard does not accept
browser automation, so every step is the owner's, typed in the owner's
signed-in session. Edits stay a draft until **Submit for review**; the public
item keeps showing 0.5.0 until the new version is published.

Do the tabs in this order.

### 1. Package tab

| Field | Action |
| --- | --- |
| Upload new package | Upload `readela-0.5.1-chrome.zip`, the archive built from the frozen commit, whose SHA-256 is the one in the release evidence. The dashboard then shows the draft version 0.5.1 |

The title (Readela) and the summary come from the package and need no
typing. After the upload, check that the summary shown on the Store listing
tab is the Short summary above. The upload is also what adds Persian and Arabic
to the list of languages on that tab: the dashboard offers a language only when
the package has a `_locales` folder for it.

### 2. Store listing tab

English stays as it is: description, category (Accessibility), icon,
screenshots, small promo tile and the additional fields. The tile cannot be
given in a language of its own.

For Persian, then for Arabic, choose the language in the list at the top of the
tab and fill in two fields:

| Field | Persian | Arabic |
| --- | --- | --- |
| Description | Description in Persian above | Description in Arabic above |
| Screenshots of that language | The five of `docs/store-images/fa/`, in order | The five of `docs/store-images/ar/`, in order |

The store shows the images of a language before the ones that belong to no
language. A promotional video stays empty.

### 3. Privacy practices tab

No change from 0.5.0. For reference, what it holds: the single purpose below;
the Storage and Host permission texts above; "No, I am not using remote code";
**Website content** ticked and nothing else; the three certifications ticked;
the privacy policy at
https://github.com/amir42com/readela/blob/main/docs/privacy-policy.md.

Single purpose description:

```text
Readela makes long and multilingual responses on chatgpt.com and claude.ai comfortable to read within the original page: reading colours, typography, text width, text direction, and a saved place for where the reader stopped. It does nothing else.
```

Why the data-usage answers stay as they are:

- **Website content** is ticked because Readela reads the text of the
  conversation on the two sites. It does so in the page, in memory; it does
  not transmit it and stores none of it in readable form. The dashboard's
  word is "collects"; the box is ticked because the content is handled, and
  the privacy policy says exactly how.
- **Web history** is not ticked: Readela keeps no list of pages visited. A
  saved place is made only when the reader asks for one, in the conversation
  open at that moment, and holds a hash fingerprint of that conversation's
  identifier, not its address or title.
- **User activity** is not ticked: Readela records no clicks, scrolling,
  pointer position or keys. A search for a saved place stops when the reader
  scrolls, clicks or presses a key, without looking at which.
- **Personally identifiable information, health, financial and payment,
  authentication, personal communications, location:** none is handled as
  such. A conversation can contain anything its writer put in it; Readela
  treats all of it as website content, in the way described.
- The certifications: no sale or transfer of user data to third parties
  outside the approved use cases; no use or transfer for purposes unrelated
  to the single purpose; no use or transfer to determine creditworthiness or
  for lending. All three hold: Readela transmits nothing, so it has nothing
  to sell, transfer or use elsewhere. The exact wording of the boxes is read
  from the dashboard.

### 4. Distribution tab

No change: public, all regions, free, no in-app purchases.

### 5. Test instructions tab

No change from 0.5.0. No username or password. The field for further
instructions takes at most 500 characters, so it gets this shorter text (452 characters), not the
Reviewer notes:

```text
No account or credentials are needed for the extension. To test: open a conversation on chatgpt.com (a signed-out chat works) or claude.ai. In the Readela popup pick Comfort, Paper or Night; open Adjust and change Text width. Ask for Persian or Arabic mixed with English: those paragraphs read right-to-left; code stays left-to-right. Save my place, scroll away, Return to my place. Off restores the page. Source and tests: github.com/amir42com/readela
```

### 6. Submit

**Submit for review** opens a dialog with a checkbox that publishes the item
by itself as soon as the review passes. With it ticked, passing review is
publication. With it cleared, the reviewed version waits and is published by
the owner's own click, within 30 days of passing; after that the submission
goes back to a draft. Which of the two is the owner's decision at the
publication Gate. Until the new version is published, people who have
Readela keep 0.5.0 and the public page does not change; when it is, their
browsers update by themselves, and since the permissions are the same no one
is asked to approve anything.

## Firefox Add-ons (AMO)

For 0.5.1 only the Persian text of the product page is entered (part 2). Part 1
is what a new version takes; 0.5.0 was the last to go through it.

Add-on `readela`, in the Developer Hub at
https://addons.mozilla.org/developers/addon/readela/. On AMO a listed
version that passes the automatic checks can be public within minutes of
**Submit Version**: that button is the publication, not a draft. Edits to the
product page are public as soon as they are saved.

### 1. New version

Manage Status & Versions, then Upload a New Version.

| Step | Action |
| --- | --- |
| Upload | `readela-0.5.0-firefox.zip`, the archive built from the frozen commit, whose SHA-256 is the one in the release evidence |
| Compatibility | Tick Firefox and Firefox for Android. The check on a real phone is recorded in `docs/evidence/2026-10-31-readela-firefox-for-android.md`. The manifest's `gecko_android` entry sets the Android range, which AMO then shows as locked |
| Validation | Read the result. Errors stop the submission; warnings are read and recorded |
| Source code | "Yes": upload `readela-0.5.0-source.zip` (see Source code submission) |
| Release notes | The Release notes for 0.5.0 above |
| Notes to reviewer | The Reviewer notes above, followed by the paragraph under Source code submission |
| Submit Version | The publication step |

### 2. Product page

Edit Product Page, after the new version is public, so that the page never
describes what the public version does not do.

| Field | Action |
| --- | --- |
| Name | For 0.5.0 and 0.5.1: Readela. With the next version: the Store title above, in English, and in Persian the one typed on Firefox Add-ons |
| Add-on URL (slug) | Leave as it is: readela |
| Summary (max 250 characters) | Replace with the Short summary above |
| Description | Replace with the Description above |
| Categories (Firefox desktop, up to two) | Leave as they are: Language Support; Appearance |
| Experimental | No |
| Requires payment | No |
| License | Leave as it is: MIT License |
| Privacy policy | Replace with the text of `docs/privacy-policy.md` as it is on `main` |
| Homepage | Leave as it is: https://amir42.com |
| Support email | Leave as it is: hello@amir42.com |
| Support site | Leave as it is: https://github.com/amir42com/readela/issues |
| Icon | Leave as it is (the icon did not change) |
| Screenshots | Delete the five screenshots of 0.4.0. Upload the five of the table above in order, each with its caption |

Data collection: the manifest declares
`data_collection_permissions.required: ["none"]`, which Firefox shows at
installation as collecting no data. It is true of 0.5.0: Readela transmits
nothing, so it collects nothing in Mozilla's sense of the word. It uses the
conversation text in the page and passes it on to no one; what the site
itself does with a conversation is the site's.

For the Persian text, choose Persian in the list of languages of the edit
form, then enter the text and the five captions under "The Persian text for
Firefox Add-ons" above. The English fields are not touched. AMO has no
Arabic: it is not among the languages of the site.

### Source code submission

The packaged `content.js`, `background.js` and `popup/popup.js` are produced
by esbuild from the ES modules under `src/`, and `content.css` by the build
script from `src/page/style.js`, so the source archive is submitted with the
package.

- Archive: `dist/packages/readela-0.5.0-source.zip`, written by
  `npm run source-package`: the complete tracked tree of the frozen commit
  (readable source, `package.json`, `package-lock.json`, build scripts, tests
  and documentation; no `node_modules`, caches or build output). Its bytes
  name the commit it was made from, so it is made from the frozen commit and
  from no other.
- For the notes to the reviewer:

  ```text
  Source: the attached archive is the complete repository tree of the release commit, also public at https://github.com/amir42com/readela (tag v0.5.0).

  To build:
    unzip readela-0.5.0-source.zip
    cd readela-0.5.0-source
    npm ci
    npm run package

  Requires Node.js 22.15 or newer with its bundled npm. The build was verified on Windows 11 with Node.js 22.23.1 and gave the same bytes with Node.js 20.20.2; no step is specific to an operating system. npm ci installs exactly the versions in package-lock.json. The build uses esbuild 0.28.2 and nothing else; the other two development dependencies (puppeteer-core, @puppeteer/browsers) drive browsers in the tests and take no part in the build. The output is not minified.

  Result: dist/firefox/ (21 files in 0.5.0, 24 from 0.5.1) is the content of the submitted package, and dist/packages/readela-0.5.0-firefox.zip is the archive. The archive is written with sorted entries and a fixed timestamp, so the same files give the same bytes; if the archive bytes differ in another environment, the extracted files are what to compare. The fonts under fonts/ are copied unchanged from src/fonts/, where README.md records their upstream sources, versions and SHA-256 digests.
  ```

## Microsoft Edge Add-ons

Not submitted yet. The steps below are for a first submission, in Partner Center
at https://partner.microsoft.com/dashboard/microsoftedge. Limits and field names
are those of Microsoft's documentation as read on 2026-12-27
([publishing](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension),
[policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies)).

Two of Microsoft's policies shape the text:

- **1.1.2:** an extension "must not reference other browsers". The description,
  the notes and the images entered here therefore name none.
- **1.5.2:** the privacy policy "should primarily refer to the Microsoft Edge
  browser and not other browsers". Edge has its own page for it,
  `docs/privacy-policy-edge.md`.

### 0. Developer account

Once, and free of charge: sign in with a personal Microsoft account (or GitHub)
at https://partner.microsoft.com/dashboard/microsoftedge/public/login and
register for the Microsoft Edge program. Account type **Individual** (it cannot be
changed later), publisher display name **Amir42**. The agreement is the owner's
to read and accept.

### 1. Package

**Create new extension**, then upload `readela-0.5.1-chrome.zip` from the release
`v0.5.1`, SHA-256
`191544c17f02be186ded01a1f5705a01fd5add5da4210939c4249c0f297c40aa`. Edge takes the
Chrome package byte for byte; there is no package of its own.

### 2. Availability

Visibility **Public**; markets as they are (all).

### 3. Properties

| Field | Value |
| --- | --- |
| Category | Accessibility. If the list does not have it, Productivity |
| Website | https://amir42.com |
| Support contact detail | https://github.com/amir42com/readela/issues |
| Mature content | not ticked |

### 4. Privacy

| Field | Value |
| --- | --- |
| Single purpose description | The one under Chrome Web Store, part 3 |
| Permission justification | The Storage and Host permission texts above |
| Remote code | "No, I am not using remote code" |
| Data usage | **Website content**, if the list has it, and nothing else, for the reasons given under Chrome Web Store, part 3. Then the certifications |
| Privacy policy URL | https://github.com/amir42com/readela/blob/main/docs/privacy-policy-edge.md |

### 5. Store listings

Name and short description come from the package. English is filled in first;
Persian and Arabic are added with **Add a language** if they are not in the table
already.

| Field | Value |
| --- | --- |
| Description (250 to 10,000 characters) | The Description above in that language, with its line that names browsers replaced by the line below |
| Extension logo | `docs/store-images/logo-300.png` (300x300) |
| Small promotional tile | `docs/store-images/promo-small-440x280.png` |
| Large promotional tile | empty; it is optional |
| Screenshots (at most 6) | The five images of that language, in order |
| Video | empty |
| Search terms (at most 7 terms, 30 characters each, 21 words together) | The terms below, in English only |

The logo, the tile and the images can be given to another language with
**Duplicate**; the images of Persian and Arabic are their own.

The line that replaces the one with browsers, in English:

```text
Works on chatgpt.com and claude.ai.
```

In Persian:

```text
روی chatgpt.com و claude.ai کار می‌کند. پنجره تنظیمات افزونه به زبان انگلیسی است.
```

In Arabic:

```text
يعمل على chatgpt.com وclaude.ai. نافذة إعدادات الإضافة باللغة الإنجليزية.
```

After saving the Persian text, look at it: if words run together, the dashboard
has removed the zero-width non-joiner, as Firefox Add-ons does, and the text for
Firefox Add-ons is used with the same line replaced.

Search terms:

```text
reading comfort
readable font
dark reading theme
right to left text
RTL Persian Arabic
ChatGPT reader
Claude reader
```

### 6. Notes for certification

```text
Readela has a content script on https://chatgpt.com/* and https://claude.ai/*, a popup, one page opened once after install and a small background script. No server or network access; code not minified; no remote code. Permissions: storage and the two sites.

No account is needed for the extension. chatgpt.com works signed out. claude.ai needs an account of that site; the extension does the same there.

How to test:
1. Open https://chatgpt.com, ask for a long answer with a list, and open the Readela popup.
2. Pick Comfort, Paper or Night, then open Adjust and change Text width: the text of the answer changes; code and the site's controls do not.
3. Ask for a Persian or Arabic answer with English terms: those paragraphs read right-to-left.
4. Choose Save my place, scroll away, then Return to my place.
5. Switch Readela off: the page returns to normal.

A conversation that was open before the installation has to be reloaded once; the popup says so.

Fonts: three unmodified files under the SIL Open Font License (Inter 4.1, Vazirmatn 33.003), available to the two sites only.

Source: https://github.com/amir42com/readela
```

**Publish** submits it. Certification takes up to seven business days, and the
extension is public as soon as it passes.

### After it is public

The other places that list the browsers change then, not before: the Description
of the other two stores (in the next release that touches them), the README, the
description of the repository, and the Readela page of amir42.com.
