// Background component. It does two things for the bookmark, two at an
// installation, and one when access to a site changes:
//
// - it hears the commands the browser manages for Readela (save or update the
//   bookmark, return to it, remove it) and passes each to the page in the tab
//   it was given for; the page does the work, by the same functions the
//   popup's buttons call;
// - it is the one writer of the stored bookmarks. A page asks for a change
//   and this component makes it, one change after another, each against what
//   is stored at that moment, and answers once the browser has stored it. Two
//   tabs that save at the same moment therefore cannot lose one another's
//   bookmark;
// - when Readela is installed, and only then, it opens the page that lets the
//   reader pick a look. Never after an update;
// - when Readela is installed or updated it registers its content script for
//   the sites a reader allows separately. The browser runs it there only once
//   the reader has;
// - when the reader takes that access back, also in the browser's own settings,
//   it switches Readela off for the site, so that a page still open is let go.
//
// It keeps nothing between two changes but their order, sets no timer, makes
// no request and asks the reader for nothing. The browser starts it when a command or a request arrives and
// lets it go afterwards; one that starts again starts from what is stored.

import { OPTIONAL_SITE, hasAccess, registerOptionalSites } from "../browser/access.js";
import { api } from "../browser/api.js";
import { answerMarkChanges, askTab } from "../browser/messages.js";
import { COMMANDS } from "../browser/shortcut.js";
import { createMarkWriter, switchOffFor } from "../browser/storage.js";

/**
 * Pass a command to the tab it was given in: the tab the browser names, or
 * the active tab of the window last in front. A tab that is not a supported
 * page has no one to answer, and nothing happens.
 *
 * @param {string} command
 * @param {{ id?: number } | undefined} tab
 */
export async function onCommand(command, tab) {
  const request = COMMANDS.find((entry) => entry.name === command)?.request;
  if (request === undefined) return { status: "unavailable" };
  let target = tab?.id ?? null;
  if (target === null) {
    try {
      const [active] = await api.tabs.query({ active: true, lastFocusedWindow: true });
      target = active?.id ?? null;
    } catch {
      target = null;
    }
  }
  return askTab(target, request);
}

// Firefox for Android offers no commands: a phone has no keyboard to give
// them. There the bookmark is used from the popup, and this component still
// writes it.
api.commands?.onCommand?.addListener(onCommand);
answerMarkChanges(createMarkWriter());

/**
 * Register the content script for the optional sites: the browser forgets it
 * with every update. And open the page for a new reader, once: not after an
 * update of Readela or of the browser.
 *
 * @param {{ reason: string }} details
 */
export async function onInstalled({ reason }) {
  registerOptionalSites().catch(() => {}); // the other sites do not depend on it
  if (reason !== "install") return;
  try {
    await api.tabs.create({ url: api.runtime.getURL("welcome/welcome.html") });
  } catch {
    // No window to open it in. The popup says the same.
  }
}
api.runtime.onInstalled?.addListener(onInstalled);

/** Access was given: register again, in case that failed at the installation. */
export async function onAccessGiven() {
  registerOptionalSites().catch(() => {});
}
api.permissions?.onAdded?.addListener(onAccessGiven);

/**
 * Access was taken back. The browser starts the content script no more, but
 * one that already runs in an open page goes on: it follows the stored choice.
 */
export async function onAccessTaken() {
  if (!(await hasAccess())) await switchOffFor(OPTIONAL_SITE).catch(() => {});
}
api.permissions?.onRemoved?.addListener(onAccessTaken);
// Reachable by name inside this component only, so that the handler can be
// called where a key the browser manages cannot be pressed: in the tests.
globalThis.readelaOnCommand = onCommand;
