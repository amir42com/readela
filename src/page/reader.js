// Page integration: reads the conversation, marks its blocks for the reading
// aspects that are switched on, keeps the marks current while content streams
// in, and keeps the saved place (the reader's bookmark).
//
// Readela's whole footprint in the page is a set of `data-readela-*`
// attributes, plus a few `--readela-*` custom properties: on a list or
// quotation that needs mirroring, on a rounded unit that keeps the site's
// presentation under a reading theme, and on the root element while a reading
// theme or Readela Sans is on or the text is set wider. Text nodes, element structure, page-owned
// attributes and page-owned styles are never written, so removing the
// footprint restores the page's own presentation exactly.
//
// This file follows the page and carries out what the reader asks for. The
// parts it puts together:
//   page.js      the document, the shared state, writing and removing marks
//   surface.js   what in a response is Readela's and what stays the site's
//   column.js    how wide the text is set, and the room there is for it
//   blocks.js    direction, alignment and mirroring of the reading text
//   places.js    the saved place: finding, showing and choosing it
//   search.js    Return: the search for a place and the way to it
//   rows.js      the bookmarks in the site's own lists

import {
  conversationKey,
  createPlace,
  indexMarks,
  locatePlace,
  normalizeMarks,
  normalizePreferences,
  samePlace,
} from "../core/index.js";
import { createBlocks } from "./blocks.js";
import { createColumn } from "./column.js";
import { ELEMENT, createPage } from "./page.js";
import { createPlaces } from "./places.js";
import { createRows } from "./rows.js";
import { createSearch } from "./search.js";
import { MARK, ROOT_MARKS, SITE_PROPERTIES } from "./style.js";
import { createSurface } from "./surface.js";

// Streaming produces many small mutations; they are handled together. A
// response that arrives whole is marked as it arrives instead, before the
// browser has styled or laid it out, so it is styled and laid out once, with
// the marks, and not a second time for them; what has to be measured for it
// waits with the rest.
const FLUSH_DELAY_MS = 60;

// A site changes conversation without loading a page. Where the browser says
// so itself (the Navigation API), nothing runs until it does. Elsewhere the
// address is compared with the one last seen on a beat, this often, while the
// page is in view, and nothing else is done on a beat unless it changed.
// After a change the conversation region is looked at again on the next few
// beats, because a site can show a conversation it kept hidden a moment after
// the address; then the beats stop again where the browser reports changes.
const ROUTE_CHECK_MS = 1000;
const ROUTE_SETTLE_BEATS = 4;

// A page that changed this short a time ago may still be loading its replies.
const STILL_CHANGING_MS = 1500;

/**
 * @param {object} options
 * @param {Document} options.document
 * @param {import("./sites/index.js").Site} options.site a site adapter; see `sites/index.js` for the contract
 * @param {() => boolean} [options.isAlive] returns false once the extension
 *   that owns this reader is gone; the reader then removes its footprint.
 * @param {(request: object) => Promise<object>} [options.store] asks for a
 *   change of the stored places (see `changeFor` in the core) and resolves
 *   with what is stored afterwards; the reader never writes them itself
 */
export function createReader({
  document,
  site,
  isAlive = () => true,
  store = () => Promise.reject(new Error("no store")),
}) {
  const page = createPage({ document, site });
  const { view, root, candidates, anyMark, whole, state } = page;
  const { reading, theming, scopeElement, setMark, removeProperties, clearIsland, clearMarks, conversation } = page;
  const column = createColumn(page);
  const { measureColumn, examineColumn } = column;
  const surface = createSurface(page, column);
  const { ownsProse, partKind, markIsland, examineIslands, measureSite, measureFont, watchSite } = surface;
  const blocks = createBlocks(page, surface);
  const { processTree, examineBlocks, holdPlain, outermostCandidate, forgetMirrors } = blocks;
  const places = createPlaces(page, surface);
  const { shown, responses, blockToSave, positionOf, locate, keepPlace, hidePlace, flash, lookAgain } = places;
  const search = createSearch(page, places);
  const { searchFor, arrive } = search;
  const rows = createRows(page, { store, wake, setMarks });
  const { ownRow, markRows, learnRow } = rows;

  let observer = null;
  let timer = null;
  let routeTimer = null;
  // Whether the browser reports a change of address by itself.
  const routeEvents = typeof view.navigation?.addEventListener === "function";
  let pathSeen = null; // the address path at the last beat
  let beatsLeft = 0; // beats on which the region is still looked at after a change
  const pending = new Set();
  let arrived = []; // trees marked as they arrived, since the last flush
  let scopeSeen = null; // the conversation region the marks were made for
  let routeSeen = null;

  // Everything that waits to be measured, blocks first: their marks decide
  // what a unit beside them looks like. The width comes before both, since
  // it decides how everything in a response is laid out.
  function examine(scope) {
    examineColumn(scope);
    examineBlocks();
    examineIslands();
    holdPlain();
  }

  // Remove every block mark and keep the saved place, which does not depend
  // on the reading aspects.
  function clearBlocks() {
    forgetMirrors();
    const place = shown();
    const quality = place?.element.getAttribute(MARK.place) ?? null;
    const flashing = place?.element.hasAttribute(MARK.flash) ?? false;
    for (const element of document.querySelectorAll(anyMark)) clearMarks(element);
    removeProperties(root, Object.values(SITE_PROPERTIES));
    column.forget();
    if (quality !== null) place.element.setAttribute(MARK.place, quality);
    if (flashing) place.element.setAttribute(MARK.flash, "");
  }

  // ---------------------------------------------------------------------------
  // What the reader asks for

  /**
   * What Readela finds to read on this page:
   *   "ready"      replies, by the site's own structure, also on a page whose
   *                address names no conversation (a temporary or a shared one)
   *   "elsewhere"  no reply, and the page is not a conversation
   *   "waiting"    no reply yet, on a page that is still changing
   *   "part"       no reply, and only some text Readela can set
   *   "unread"     nothing Readela can read
   * Asked for by the popup, never on a beat.
   *
   * @returns {"ready" | "elsewhere" | "waiting" | "part" | "unread"}
   */
  function pageState() {
    const scope = scopeElement();
    for (const element of scope.querySelectorAll(site.prose)) if (ownsProse(element, scope)) return "ready";
    if (conversation() === null) return "elsewhere";
    if (document.readyState !== "complete" || Date.now() - state.changedAt < STILL_CHANGING_MS) return "waiting";
    const text = [...scope.querySelectorAll(`[${MARK.top}]`)];
    return text.some((element) => element.closest(site.user) === null) ? "part" : "unread";
  }

  /** Whether this conversation has a saved place. */
  function placeStatus() {
    if (state.preferences === null) return { status: "off" };
    const { status } = locate();
    return { status: status === "nowhere" || status === "none" ? status : "saved" };
  }

  /**
   * Save the place the reader is at as this conversation's saved place.
   * Nothing is shown and nothing is reported as saved before the browser has
   * stored it. A conversation that has no place yet is refused when every
   * place is in use; no other place is given up for it.
   */
  async function savePlace() {
    if (state.preferences === null) return { status: "off" };
    const id = conversation();
    if (id === null) return { status: "nowhere" };
    const found = responses();
    const target = blockToSave(found);
    if (target === null) return { status: "nothing" };

    const key = conversationKey(site.id, id);
    const { response, index } = target;
    const record = { ...createPlace(response, index, positionOf(response.blocks[index].element)), k: key };
    // A place that could not be told from an identical one is not saved.
    const check = locatePlace(record, found);
    if (check.status !== "exact" || found[check.message] !== response || check.block !== index) {
      return { status: "ambiguous" };
    }
    if (state.saved.full && !state.saved.byKey.has(key)) return { status: "full" };
    // The row of this conversation in the site's list, where its address
    // does not say so itself; one that was known is kept until another is seen.
    const row = ownRow() ?? state.saved.byKey.get(key)?.r ?? null;
    if (row !== null) /** @type {{ r?: string }} */ (record).r = row;

    search.stop();
    let stored;
    try {
      stored = await store({ change: "save", key, place: record });
    } catch {
      return { status: "failed" };
    }
    const now = indexMarks(stored);
    if (!samePlace(now.byKey.get(key) ?? null, record)) {
      return { status: now.full && !now.byKey.has(key) ? "full" : "failed" };
    }
    state.saved = now;
    if (state.preferences === null) return { status: "saved" };
    watch();
    markRows();
    return { status: "saved", element: locate().element ?? null };
  }

  /**
   * Bring the saved place into view. Nothing is reported as reached unless the
   * place is trusted and seen clearly in view; a place that is not found stays
   * saved.
   */
  async function returnToPlace() {
    if (state.preferences === null) return { status: "off" };
    search.stop();
    let found = locate();
    const searched = found.status === "absent";
    if (searched) found = await searchFor(found.record);
    if (found.status === "stopped" || found.status === "nowhere" || found.status === "none") return { status: found.status };
    if (!found.element) return { status: "unresolved" };
    const reached = await arrive(found.element, searched);
    if (reached === null) return { status: "unresolved" };
    if (reached.status === "stopped") return { status: "stopped" };
    return { status: reached.status === "exact" ? "arrived" : "approximate" };
  }

  /** Forget this conversation's saved place, once the browser has removed it. */
  async function clearPlace() {
    if (state.preferences === null) return { status: "off" };
    const id = conversation();
    if (id === null) return { status: "nowhere" };
    const key = conversationKey(site.id, id);
    search.stop();
    let stored;
    try {
      stored = await store({ change: "remove", key });
    } catch {
      return { status: "failed" };
    }
    const now = indexMarks(stored);
    if (now.byKey.has(key)) return { status: "failed" };
    state.saved = now;
    hidePlace();
    watch();
    markRows();
    return { status: "none" };
  }

  /**
   * Save or update the place as `savePlace` does, for a command that comes
   * without the popup: the saved paragraph says so itself, for a moment.
   */
  async function quickSave() {
    const answer = await savePlace();
    if (answer.status === "saved" && answer.element && state.preferences !== null) flash(answer.element);
    return answer;
  }

  /** Take the stored places, at start and whenever they change in storage. */
  function setMarks(next) {
    state.saved = indexMarks(normalizeMarks(next));
    if (state.preferences === null) return;
    watch();
    markRows();
    // The row of this conversation may be one the changed places do not name.
    wake(2);
    lookAgain();
    keepPlace();
  }

  // ---------------------------------------------------------------------------
  // Following the page
  //
  // What keeps Readela current, and nothing more:
  //   - changes to the document, gathered and handled together (flush);
  //   - a change of address, which a site makes without loading a page: by
  //     the browser's own event for it, or, where there is none, by comparing
  //     the address once a second while the page is in view (beat);
  //   - the stored preferences and places, as they change.
  // Off, and with every aspect Original and nothing saved, none of this runs.

  // Move the marks to the conversation now shown, where that has changed, and
  // bring the site's lists up to date where their rows have.
  function follow() {
    if (state.preferences === null) return;
    const scope = scopeElement();
    if (scope !== scopeSeen) {
      scopeSeen = scope;
      const place = shown();
      if (place !== null && !scope.contains(place.element)) hidePlace();
      for (const element of document.querySelectorAll(anyMark)) {
        if (!scope.contains(element)) clearMarks(element);
      }
      if (reading()) {
        processTree(scope, scope);
        if (theming()) measureSite(scope);
        measureFont(scope);
        measureColumn(scope);
        examine(scope);
      }
    }
    const route = conversation();
    if (route !== routeSeen) {
      routeSeen = route;
      search.stop();
      lookAgain();
    }
    if (rows.changed()) {
      markRows();
      learnRow();
    }
  }

  // One beat. Where the browser does not report it, the address is compared
  // with the one last seen. Only after a change, and on the few beats that
  // follow it, is anything else looked at.
  function beat() {
    if (state.preferences === null) return;
    if (!isAlive()) {
      stop();
      return;
    }
    const path = document.location.pathname;
    if (path !== pathSeen) {
      pathSeen = path;
      beatsLeft = ROUTE_SETTLE_BEATS;
    }
    if (beatsLeft > 0) {
      beatsLeft -= 1;
      follow();
      learnRow();
      keepPlace();
    }
    keepBeat();
  }

  // Look at the page again on the next `beats` beats.
  function wake(beats) {
    beatsLeft = Math.max(beatsLeft, beats);
    keepBeat();
  }

  // The browser's own word that the address changed. It arrives while the
  // site is still changing it, so nothing is looked at here: the next beats do.
  function onRoute() {
    if (state.preferences === null) return;
    wake(ROUTE_SETTLE_BEATS);
    if (timer === null) timer = view.setTimeout(flush, FLUSH_DELAY_MS);
  }

  function flush() {
    timer = null;
    if (state.preferences === null) return;
    if (!isAlive()) {
      stop();
      return;
    }

    follow();
    // What arrived whole and was marked at once belongs to the conversation
    // shown, or its marks go again.
    for (const tree of arrived) {
      if (tree.isConnected && !scopeSeen.contains(tree)) {
        for (const element of [tree, ...tree.querySelectorAll(anyMark)]) clearMarks(element);
      }
    }
    arrived = [];
    if (reading()) {
      const scope = scopeSeen; // found by follow, a moment ago
      const roots = new Set();
      for (let node of pending) {
        if (!node.isConnected) continue;
        if (!scope.contains(node)) {
          if (node.contains(scope)) roots.add(scope);
          continue;
        }
        const shut = node.closest(site.exclude);
        if (shut !== null) {
          // What is never touched is not read. Where it stands inside a
          // response, though (a field to type in that the site puts there a
          // moment after the response), what the response is made of has
          // changed, and the response is looked at again from just outside it.
          let outer = shut;
          for (let up = outer.parentElement?.closest(site.exclude); up; up = up.parentElement?.closest(site.exclude)) outer = up;
          node = outer.parentElement;
          if (!node || !site.prose || !scope.contains(node) || node.closest(site.prose) === null) continue;
        }
        // A kept unit whose content changed is examined again as the site made it.
        const unit = node.closest(`[${MARK.island}]`);
        if (unit) clearIsland(unit);
        // Changes that neither sit in nor bring in readable content are skipped.
        if (site.within && !node.closest(site.within) && !node.querySelector(site.within)) continue;
        roots.add(outermostCandidate(node, scope) ?? node);
      }
      for (const tree of roots) {
        let covered = false;
        for (const other of roots) covered ||= other !== tree && other.contains(tree);
        if (!covered) processTree(tree, scope);
      }
      if (theming()) measureSite(scope);
      examine(scope);
    }
    pending.clear();
    keepPlace();
  }

  // A response that arrives whole (a conversation shown, an earlier part
  // loaded, a row of a long conversation scrolled into the document) is
  // marked now, in the same turn of the browser as it arrived, so the first
  // time the browser styles and lays it out is with the marks. Only marks are
  // written here; whatever has to be measured waits for the flush.
  function markArrivals(nodes) {
    for (const node of nodes) {
      if (!node.isConnected || node.closest(site.exclude)) continue;
      // The region it arrived in, without asking the browser what is shown:
      // the one known, or the one it came with. The flush checks.
      const scope =
        scopeSeen?.isConnected && scopeSeen.contains(node)
          ? scopeSeen
          : (node.closest(site.scope) ?? (node.matches(site.scope) ? node : node.querySelector(site.scope)));
      if (scope === null) continue;
      if (site.within && !node.closest(site.within) && !node.querySelector(site.within)) continue;
      const tree = outermostCandidate(node, scope) ?? node;
      processTree(tree, scope);
      arrived.push(tree);
    }
  }

  // A part that arrives by itself in a response already on the page (a card
  // streamed in after the text before it) and stays the site's is given the
  // site's own ground at once, as a unit of a response that arrives whole is,
  // so that it is readable from the first frame under a reading theme. Only
  // the document is read; the flush decides everything else.
  function markArrivedPart(node) {
    const surface = node.parentElement?.closest(`[${MARK.sheet}]`);
    if (!surface || !scopeSeen?.isConnected || node.closest(`[${MARK.island}], [${MARK.top}]`)) return;
    let part = node;
    while (part.parentElement !== surface) part = part.parentElement;
    if (partKind(part, surface, scopeSeen) === "unit") markIsland(part);
  }

  function onMutations(records) {
    state.changedAt = Date.now();
    const coming = []; // added nodes that are or hold a whole response or message
    for (const record of records) {
      const { target } = record;
      if (record.type === "attributes") {
        // The address of a link in the site's lists changed in place; or an
        // element became somewhere to type, or stopped being one, where it
        // stands: what is in it is then looked at again.
        if (record.attributeName === "contenteditable") pending.add(target);
        else if (site.rows && target.matches(site.rows)) rows.noteChange();
        continue;
      }
      // What is typed is none of the reader's business: nothing in an
      // editable field is ever read, and typing changes it key by key.
      const holder = target.nodeType === ELEMENT ? target : target.parentElement;
      if (holder === null || holder.isContentEditable) continue;
      if (record.type === "characterData") {
        pending.add(holder);
        continue;
      }
      let textChanged = record.removedNodes.length > 0;
      for (const node of record.addedNodes) {
        if (node.nodeType !== ELEMENT) {
          textChanged = true;
          continue;
        }
        if (whole !== null && (node.matches(whole) || node.querySelector(whole) !== null)) {
          coming.push(node);
        } else {
          pending.add(node);
          if (theming() && node.isConnected) markArrivedPart(node);
        }
        if (site.rows && !rows.changed() && (node.matches(site.rows) || node.querySelector(site.rows) !== null)) {
          rows.noteChange();
        }
      }
      // A block whose own text changed is measured again; a plain wrapper
      // that only lost children is not worth a pass over everything in it.
      if (textChanged && target.nodeType === ELEMENT && target.closest(candidates)) pending.add(target);
    }
    if (coming.length > 0) {
      // With no reading aspect on there is nothing to mark, only a saved
      // place to look for; that, and an extension that has gone, are the
      // flush's business.
      if (reading() && isAlive()) markArrivals(coming);
      else for (const node of coming) pending.add(node);
    }
    const waiting = pending.size > 0 || rows.changed() || arrived.length > 0;
    if (waiting && timer === null) timer = view.setTimeout(flush, FLUSH_DELAY_MS);
  }

  // The beat runs only while the page is observed and in view, and, where the
  // browser reports changes of address, only while there is something left to
  // look at. A page that comes back into view is looked at once, at once.
  function keepBeat() {
    const wanted = observer !== null && document.visibilityState !== "hidden" && (!routeEvents || beatsLeft > 0);
    if (wanted && routeTimer === null) {
      routeTimer = view.setInterval(beat, ROUTE_CHECK_MS);
    } else if (!wanted && routeTimer !== null) {
      view.clearInterval(routeTimer);
      routeTimer = null;
    }
  }

  function onVisibility() {
    if (observer === null || document.visibilityState === "hidden") {
      keepBeat();
      return;
    }
    wake(1);
    beat();
  }

  // The page is observed only while there is something to keep current: a
  // reading aspect that changes the page, or a saved place.
  function watch() {
    const needed = state.preferences !== null && (reading() || state.saved.size > 0);
    if (needed && observer === null) {
      observer = new view.MutationObserver(onMutations);
      // Two attributes are observed: the address of a link, for the rows of
      // the site's lists, and whether an element is somewhere to type.
      observer.observe(root, { childList: true, subtree: true, characterData: true, attributeFilter: ["href", "contenteditable"] });
      document.addEventListener("visibilitychange", onVisibility);
      if (routeEvents) view.navigation.addEventListener("currententrychange", onRoute);
      pathSeen = document.location.pathname;
      wake(ROUTE_SETTLE_BEATS);
    } else if (!needed && observer !== null) {
      observer.disconnect();
      observer = null;
      document.removeEventListener("visibilitychange", onVisibility);
      if (routeEvents) view.navigation.removeEventListener("currententrychange", onRoute);
      beatsLeft = 0;
      keepBeat();
      if (timer !== null) view.clearTimeout(timer);
      timer = null;
      pending.clear();
      arrived = [];
    }
  }

  function setRootMarks() {
    for (const [preference, name] of Object.entries(ROOT_MARKS)) {
      const value = state.preferences[preference];
      setMark(root, name, value === "page" ? null : value);
    }
  }

  /** Remove Readela's footprint and release everything it holds. Safe to call repeatedly. */
  function stop() {
    state.preferences = null;
    search.stop();
    observer?.disconnect();
    observer = null;
    document.removeEventListener("visibilitychange", onVisibility);
    if (routeEvents) view.navigation.removeEventListener("currententrychange", onRoute);
    beatsLeft = 0;
    keepBeat();
    watchSite();
    if (timer !== null) view.clearTimeout(timer);
    timer = null;
    pending.clear();
    surface.forget();
    column.forget();
    blocks.forget();
    places.forget();
    arrived = [];
    scopeSeen = null;
    routeSeen = null;
    pathSeen = null;
    beatsLeft = 0;
    rows.forget();
    markRows();

    for (const element of document.querySelectorAll(anyMark)) clearMarks(element);
    for (const name of Object.values(ROOT_MARKS)) setMark(root, name, null);
    removeProperties(root, Object.values(SITE_PROPERTIES));
  }

  /**
   * Present the page according to `next`. Calling it again with the same or
   * different preferences updates in place; it never adds a second observer.
   *
   * @param {unknown} next reading preferences (validated here)
   */
  function apply(next) {
    const normalized = normalizePreferences(next);
    if (!normalized.enabled) {
      stop();
      return;
    }

    // Marks made for another direction or theme are not carried over.
    const restyled =
      state.preferences !== null && (state.preferences.direction !== normalized.direction || state.preferences.theme !== normalized.theme);
    state.preferences = normalized;
    setRootMarks();
    watchSite();
    if (restyled || !reading()) clearBlocks();
    scopeSeen = scopeElement();
    routeSeen = conversation();
    if (reading()) {
      processTree(scopeSeen, scopeSeen);
      if (theming()) measureSite(scopeSeen);
      measureFont(scopeSeen);
      measureColumn(scopeSeen);
      examine(scopeSeen);
    }
    watch();
    markRows();
    lookAgain();
    keepPlace();
  }

  return { apply, stop, setMarks, pageState, placeStatus, savePlace, quickSave, returnToPlace, clearPlace };
}
