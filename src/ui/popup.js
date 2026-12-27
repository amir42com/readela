// The popup: a look in one tap, every setting under Adjust, and the place in
// this conversation. Settings are read from and written to the shared
// preferences; the page reacts to the stored change. A place belongs to the
// conversation in the active tab, so its buttons ask that page.
//
// The line under the name says what Readela is doing on this page. Where it
// is doing nothing, a plain message says why and what helps.

import { dropAccess, hasAccess, requestAccess } from "../browser/access.js";
import { api } from "../browser/api.js";
import { askPage, reloadPage } from "../browser/messages.js";
import { assignedShortcuts, openShortcutSettings } from "../browser/shortcut.js";
import { hasPreferences, loadPreferences, savePreferences, watchMarks } from "../browser/storage.js";
import { LOOKS, MARK_LIMIT, isOnFor } from "../core/index.js";
import { lookButtons, showLook } from "./looks.js";

const GROUPS = ["theme", "direction", "font", "size", "spacing", "width"];
// The rows whose choice is written out in its cell need no second name of it.
const NAMED_ROWS = ["direction", "size", "spacing", "width"];

// What Readela is doing on the page, by what the page answers.
const STATE_NOTES = {
  asking: "",
  off: "Off",
  ready: "Working on this page",
  waiting: "Looking for replies…",
  reloading: "Reloading the tab…",
  elsewhere: "Nothing to read here yet",
  unavailable: "Nothing to read here yet",
  part: "Only partly working on this page",
  unread: "Not working on this page",
};

const CARDS = {
  unavailable: {
    title: "Open a conversation to start",
    text: (sites) => `Readela works in ${sites}. Already in a conversation? Reload the tab once.`,
  },
  // The tab was reloaded and still does not answer.
  stillUnavailable: {
    title: "Open a conversation to start",
    text: (sites) => `There is nothing Readela can read in this tab. It works in ${sites}.`,
  },
  unread: {
    title: "No replies found on this page",
    text: "Readela has changed nothing here. If a reload does not help, the site has probably changed and Readela needs an update.",
    warning: true,
  },
  part: {
    title: "No replies found on this page",
    text: "Readela can set only some of the text here. If a reload does not help, the site has probably changed and Readela needs an update.",
    warning: true,
  },
};

const ALL_OFF = "Readela is switched off for every site. Turn on the one you read in.";

// The site Readela reaches only after the reader has allowed it: the browser
// asks when its switch is turned on.
const ASKED_FOR = "gemini";
const SITE_NOTES = {
  allowed: "Readela now works in Gemini. Reload a conversation that is already open.",
  refused: "Readela still has no access to Gemini.",
};

// A page that is still loading is asked again this often, for this long.
const ASK_AGAIN_MS = 400;
const LOADING_MS = 6000;
const RELOADING_MS = 15000;

// What an action did. Each is said only when the page reports it as true. A
// save that failed may still have been written before its answer was lost,
// so it is not said that nothing changed.
const PLACE_RESULTS = {
  set: {
    saved: "Place saved. It has the same mark on the page.",
    nothing: "No reply is in view. Scroll to one, or select text in one.",
    ambiguous: "This paragraph looks the same as another one. Choose a different paragraph.",
    failed: "Could not confirm that your place was saved.",
    full: `All ${MARK_LIMIT} places are in use. Open a conversation that has one and remove it there first.`,
  },
  go: {
    arrived: "You are back at your place.",
    approximate: "You are near your place. That paragraph has changed.",
    unresolved: "Your place was not found. It is still saved.",
    stopped: "Return stopped. Your place is still saved.",
    failed: "Return did not finish. Your place is still saved.",
  },
  clear: {
    none: "Place removed.",
    // Which of the two is true is known only from what is saved afterwards.
    failed: { saved: "Could not remove your place. It is still saved.", other: "Could not confirm that your place was removed." },
  },
};
const PLACE_MOVED = "Your place is now here.";

// The results that mean the action did not do what was asked. They are shown
// as warnings: a sign before the words, and a colour of their own.
const NOT_DONE = { set: ["nothing", "ambiguous", "failed", "full"], go: ["unresolved", "failed"], clear: ["failed"] };

const BUSY_NOTES = { go: "Looking for your place…" };
const SETTINGS_FAILED = "Could not save your changes.";
const SHORTCUT_NOTE = "Open your browser’s extension shortcut settings to set or change shortcuts.";

const root = document.documentElement;
/** @returns {any} */
const $ = (id) => document.getElementById(id);
const enabled = /** @type {HTMLInputElement} */ ($("enabled"));
const siteSwitches = [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll("[data-site]"))];
const nameOf = (site) => site.labels[0].textContent;
const placeButtons = {
  set: /** @type {HTMLButtonElement} */ ($("place-save")),
  go: /** @type {HTMLButtonElement} */ ($("place-return")),
  clear: /** @type {HTMLButtonElement} */ ($("place-clear")),
};
const radios = Object.fromEntries(
  GROUPS.map((name) => [name, [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll(`input[name="${name}"]`))]]),
);

let preferences;
let first = false; // nothing was ever chosen when the popup opened
let untouched = true; // ... and nothing has been since
let page = "asking"; // what the page answers; see STATE_NOTES
let reloaded = false;
let place = "none"; // whether this conversation has a place, or why there can be none
let total = null; // conversations with a place, on every supported site, from what is stored
let said = null; // what the last action on the place has to say
let before = null; // the reader's own mix that a look replaced
let allowed = false; // whether the reader has allowed the site that is asked for
let here = null; // the switch of the site in the tab, once the page has said its name

// Requests to the page are answered one at a time and in the order they were
// made, so a slow first report can never overwrite the result of a later action.
/** @type {Promise<unknown>} */
let asked = Promise.resolve();
const ask = (request) => {
  const answer = asked.then(() => askPage(request));
  asked = answer.catch(() => {});
  return answer;
};
const LIST = new Intl.ListFormat("en-AU");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One line of words in its place, as plain words or as a warning.
function say(element, text, warning = false) {
  element.textContent = text;
  if (warning) element.dataset.kind = "warning";
  else delete element.dataset.kind;
}

const isSiteOn = (site) => isOnFor(preferences, site.dataset.site) && (allowed || site.dataset.site !== ASKED_FOR);

function render() {
  const on = preferences.enabled;
  const look = showLook(preferences);
  root.toggleAttribute("data-off", !on);
  enabled.checked = on;
  $("off-note").hidden = on;
  $("sites").hidden = !on;
  for (const site of siteSwitches) site.checked = isSiteOn(site);
  $("settings").hidden = !on;
  $("first-title").hidden = !first;
  $("mix").hidden = look !== null;
  $("undo").hidden = before === null;
  for (const name of GROUPS) {
    for (const radio of radios[name]) {
      radio.checked = radio.value === preferences[name];
      if (radio.checked && NAMED_ROWS.includes(name)) $(`${name}-value`).textContent = radio.getAttribute("aria-label");
    }
  }
  renderPage();
}

function renderPage() {
  const on = preferences.enabled;
  const offHere = on && here !== null && !isSiteOn(here);
  $("state-note").textContent = offHere ? `Off in ${nameOf(here)}` : STATE_NOTES[on ? page : "off"];
  const card = on && !offHere ? CARDS[page === "unavailable" && reloaded ? "stillUnavailable" : page] : undefined;
  $("card").hidden = card === undefined;
  if (card !== undefined) {
    const names = siteSwitches.filter(isSiteOn).map(nameOf);
    $("card-title").textContent = card.title;
    $("card-text").textContent = typeof card.text !== "function" ? card.text : names.length > 0 ? card.text(LIST.format(names)) : ALL_OFF;
    $("card-sign").toggleAttribute("hidden", !card.warning);
    for (const link of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-opens]"))) {
      const site = siteSwitches.find((one) => one.dataset.site === link.dataset.opens);
      link.toggleAttribute("hidden", Boolean(card.warning) || !isSiteOn(site));
    }
    $("card-report").hidden = !card.warning;
  }
  renderPlace();
}

function renderPlace() {
  const saved = place === "saved";
  // With a place saved it can be returned to also where the replies are not
  // recognised at the moment; without one there has to be a reply to save.
  const usable = preferences.enabled && !(here !== null && !isSiteOn(here)) && !(first && untouched) && (saved || (place === "none" && page === "ready"));
  $("place").hidden = !usable;
  $("end").hidden = usable || !preferences.enabled;
  $("sample-place").hidden = !(usable && saved);
  $("place-save-text").textContent = saved ? "Move here" : "Save my place";
  $("place-ribbon").toggleAttribute("hidden", saved);
  placeButtons.set.classList.toggle("main", !saved);
  placeButtons.set.title = "The first paragraph in view, or the one with the text you select";
  placeButtons.go.hidden = !saved;
  placeButtons.clear.hidden = !saved;
  say($("place-note"), said?.text ?? "", said?.warning ?? false);
  // The count is of what the browser has stored, never of what was asked for.
  $("place-total").textContent = total === null ? "" : total === 0 ? "none" : total === 1 ? "1 conversation" : `${total} conversations`;
}

// Turn Readela on or off for one site. Off is stored like any other choice,
// and an open page follows it at once. For the site that is asked for, access
// is given back as well. The browser asks the reader only in answer to a
// press, so that request comes first; some browsers close the popup to ask,
// and what the reader answered is then read when it is opened again.
async function switchSite(input) {
  const { site } = input.dataset;
  const on = input.checked;
  const access = site !== ASKED_FOR ? null : on ? requestAccess() : dropAccess();
  said = null;
  say($("site-note"), "");
  await update({ off: on ? preferences.off.filter((id) => id !== site) : [...preferences.off, site] });
  if (access !== null) {
    await access;
    allowed = await hasAccess();
    if (on) say($("site-note"), allowed ? SITE_NOTES.allowed : SITE_NOTES.refused);
    render();
  }
  // The page applies the stored change a moment later.
  setTimeout(() => lookAtPage(), 150);
}

// The keys the browser holds for the three commands. The browser assigns and
// checks them; the popup only says what they are, exactly as the browser
// gives them, and opens the way there. Where the browser tells nothing, as
// Firefox for Android does, nothing is shown.
async function renderShortcut() {
  const commands = await assignedShortcuts();
  $("shortcuts").hidden = commands === null;
  if (commands === null) return;
  const set = commands.filter((command) => command.keys !== "");
  $("shortcut-state").textContent = set.length === 0 ? "none set" : "";
  $("shortcut-set").textContent = set.length === 0 ? "Set shortcuts" : "Change shortcuts";
  $("shortcut-list").hidden = set.length === 0;
  $("shortcut-list").replaceChildren(
    ...set.flatMap((command) => {
      const action = document.createElement("dt");
      action.textContent = command.label;
      const keys = document.createElement("dd");
      keys.textContent = command.keys;
      return [action, keys];
    }),
  );
}

// A change of settings is shown at once and said nothing about when it is
// stored. Only a failure is said.
async function update(change) {
  preferences = { ...preferences, ...change };
  untouched = false;
  render();
  try {
    await savePreferences(preferences);
    say($("status"), "");
  } catch {
    say($("status"), SETTINGS_FAILED, true);
  }
}

const PLACES = ["none", "saved"];

function take(answer) {
  here = siteSwitches.find((site) => nameOf(site) === answer.site) ?? null;
  place = PLACES.includes(answer.status) ? answer.status : "unavailable";
  if (answer.status === "unavailable") page = "unavailable";
  else if (typeof answer.page === "string") page = answer.page in STATE_NOTES ? answer.page : "ready";
}

// Ask the page what it finds. One that is still loading its replies is asked
// again for a while before it is said that there are none.
let round = 0;
async function lookAtPage(until = Date.now() + LOADING_MS) {
  const mine = (round += 1);
  for (;;) {
    const answer = await ask("status");
    if (mine !== round) return;
    // A page of a site that is switched off has nothing to wait for.
    const site = siteSwitches.find((one) => nameOf(one) === answer.site);
    if (site !== undefined && !isSiteOn(site)) {
      take(answer);
      renderPage();
      return;
    }
    const waiting = answer.page === "waiting" || (page === "reloading" && answer.status === "unavailable");
    if (!waiting || Date.now() >= until) {
      take(answer.page === "waiting" ? { ...answer, page: "unread" } : answer);
      renderPage();
      return;
    }
    if (page !== "reloading") {
      page = "waiting";
      renderPage();
    }
    await pause(ASK_AGAIN_MS);
  }
}

// What an action has to say, from its answer and from what is saved now.
function resultOf(request, answer, had) {
  if (request === "set" && answer === "saved" && had) return { text: PLACE_MOVED, warning: false };
  const result = PLACE_RESULTS[request][answer];
  if (result === undefined) return null;
  const text = typeof result === "string" ? result : result[place === "saved" ? "saved" : "other"];
  return { text, warning: NOT_DONE[request].includes(answer) };
}

// Counts the reader's own actions, so a report asked for before an action
// never replaces that action's result.
let acted = 0;

async function act(request) {
  acted += 1;
  if (request in BUSY_NOTES) {
    said = { text: BUSY_NOTES[request], warning: false };
    renderPlace();
  }
  const had = place === "saved";
  const answer = (await ask(request)).status;
  // What the action did is said in its own words; what is saved now is asked
  // again, so the buttons never run ahead of the page.
  take(await ask("status"));
  said = resultOf(request, answer, had);
  renderPage();
  // A button that has just gone hands the keyboard on.
  if (placeButtons[request].hidden) placeButtons.set.focus();
}

function openHelp(open) {
  $("main").hidden = open;
  $("help-view").hidden = !open;
  $(open ? "help-close" : "help-open").focus();
}

function openAdjust(open) {
  $("adjust").setAttribute("aria-expanded", String(open));
  $("rows").hidden = !open;
  $("column-name").hidden = !open;
}

enabled.addEventListener("change", async () => {
  said = null;
  await update({ enabled: enabled.checked });
  // The page applies the stored change a moment later.
  setTimeout(() => lookAtPage(), 150);
});
for (const site of siteSwitches) site.addEventListener("change", () => switchSite(site));
for (const button of lookButtons()) {
  button.addEventListener("click", () => {
    // A look that replaces a mix of the reader's own can be undone.
    const mix = lookButtons().every((other) => other.getAttribute("aria-pressed") !== "true");
    if (mix) before = Object.fromEntries(Object.keys(LOOKS.original).map((aspect) => [aspect, preferences[aspect]]));
    update(LOOKS[button.dataset.look]);
  });
}
$("undo").addEventListener("click", () => {
  const mix = before;
  before = null;
  update(mix);
  $("adjust").focus();
});
$("adjust").addEventListener("click", () => openAdjust($("rows").hidden));
for (const name of GROUPS) {
  for (const radio of radios[name]) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      before = null;
      update({ [name]: radio.value });
    });
  }
}
for (const [request, button] of Object.entries(placeButtons)) {
  button.addEventListener("click", () => act(request));
}
$("reload").addEventListener("click", async () => {
  page = "reloading";
  reloaded = true;
  renderPage();
  lookButtons()[0].focus();
  if (await reloadPage()) await pause(ASK_AGAIN_MS);
  await lookAtPage(Date.now() + RELOADING_MS);
});
$("help-open").addEventListener("click", () => openHelp(true));
$("help-close").addEventListener("click", () => openHelp(false));
$("shortcut-set").addEventListener("click", async () => {
  if (!(await openShortcutSettings())) say($("shortcut-note"), SHORTCUT_NOTE);
});

const version = api.runtime.getManifest?.().version ?? "";
$("version").textContent = version;
$("version-line").hidden = version === "";
renderShortcut();

Promise.all([loadPreferences(), hasPreferences(), hasAccess()]).then(([stored, chosen, access]) => {
  preferences = stored;
  first = !chosen;
  allowed = access;
  render();
  lookAtPage();
  // The stored places, now and whenever they change, here or in another tab.
  // What an action reported stays on screen; the state beside it follows.
  watchMarks(async (marks) => {
    total = marks.items.length;
    renderPlace();
    const mine = acted;
    const answer = await ask("status");
    if (mine === acted && page !== "waiting" && page !== "reloading" && page !== "asking") {
      take(answer.page === "waiting" ? { ...answer, page } : answer);
      renderPage();
    }
  });
});
