# Readela privacy policy for Microsoft Edge

**Readela by Amir42**: browser extension. This policy is for readers who
install Readela in Microsoft Edge. It applies from version 0.5.1 and was first
published on 27 December 2026. What it says of Gemini and of a switch for each
site applies from version 0.6.0. The extension is the same in every browser it
supports; the technical controls behind this policy are in
[privacy-and-permissions.md](privacy-and-permissions.md).

## In short

- Everything Readela does happens inside Microsoft Edge, on your device.
- It reads the conversation shown on `chatgpt.com` and `claude.ai` to present
  it better. It never sends, copies or keeps the text.
- It can do the same on `gemini.google.com`, but only after you switch Gemini on
  and Microsoft Edge has asked you whether to allow it.
- It stores only your settings and your saved places, on your device.
- It makes no network request. There is no account, advertising, analytics or
  tracking.

ChatGPT, Claude and Gemini are services of their own. What you write and read there is
handled by them under their own privacy policies, whether Readela is installed
or not.

## What Readela reads

- **The conversation on the page.** Readela reads the text of messages, the
  address of the conversation and the identifiers the site writes on its
  messages. It uses them to choose the reading direction of each paragraph and
  to find the place you saved. This happens in memory, at that moment.
- **The list of your conversations.** Readela reads the address of each
  conversation link in the site's list, to mark the conversations that have a
  saved place. It does not read their titles.

It never reads the message box or any other field you type in, and it does not
record keys, clicks or the pages you visit. It changes only how the page looks:
the text, what you select and what you copy stay the same.

## What Readela stores

Both are kept in the extension's local storage in Microsoft Edge. They are not
synchronised to your Microsoft account or to any other account.

- **Your settings:** on or off, the sites you switched Readela off for, appearance, text direction, font, text size,
  line spacing and text width.
- **Your saved places:** at most 1000, one for each conversation, and only when
  you choose to save one. A saved place holds one-way fingerprints of the
  conversation, the message, the saved paragraph and the ones around it, and a few
  small numbers for its position. It holds no text, title or address. For Claude it
  also holds a fingerprint of the conversation's address in the site's list,
  which can be added later, when the list shows it.

A fingerprint cannot be turned back into text. It is not encryption: someone who
can already read the extension's storage on your device could test a guess
against it.

## Your controls

- **Turn Readela off** in its window: it stops reading the page and the page
  returns to normal. Your settings and saved places are kept.
- **Turn it off for one site** in the same window: ChatGPT, Claude and Gemini each
  have a switch. Turning Gemini off also gives back the access to it.
- **Change any setting**, or set it to Original, at any time.
- **Remove a saved place** in the conversation it belongs to.
- **Limit or withdraw access** to any of the sites on the extensions page of
  Microsoft Edge (`edge://extensions`).
- **Remove Readela** from Microsoft Edge: everything it stored is deleted.

Your settings and the number of saved places are shown in Readela's window. We
receive none of this information, so we hold nothing about you to give, correct
or delete.

## Sharing

Nothing is sold, shared or transferred to anyone, and nothing is used for a
purpose other than presenting the page to you. Readela uses no third-party
service. Its code and its fonts are inside the extension; nothing is downloaded.

## Permissions

| Permission | Why Readela needs it |
| --- | --- |
| Access to `chatgpt.com` and `claude.ai` | To read the conversation on those two sites and present it with the direction, colours and typography you chose. |
| Access to `gemini.google.com`, optional | The same, on Gemini. It is not given when you install or update Readela: Microsoft Edge asks you when you switch Gemini on. |
| `scripting` | To start Readela on Gemini after you allowed it. It gives access to no site by itself. |
| `storage` | To remember your settings and saved places on this device. |

No other site is accessed. Readela's window has ordinary links to the supported sites, our website and the
page for reporting a problem. Nothing is requested until you follow one.

## Children

Readela collects no information from anyone, including children.

## Changes

If a future version changes what Readela reads, stores or requests, this policy
is updated in the same release. Every change is visible in the history of the
public repository.

## Contact

Questions about privacy or this extension: **hello@amir42.com**.
Source code and issue tracker: <https://github.com/amir42com/readela>.
Publisher: Amir42, <https://amir42.com>.
