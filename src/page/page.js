// What every part of the page integration works with: the document and the
// site's own structure as selectors, the state the parts share, and the one
// way marks are written and taken away again.

import { changesPage, conversationId, indexMarks, normalizeMarks } from "../core/index.js";
import { ELEMENT_MARKS, ISLAND_RADIUS, MARK, MIRROR_PROPERTIES, PROTECTED, TEXT_BLOCKS } from "./style.js";

export const LISTS = "ul, ol";
export const CONTAINERS = "ul, ol, table, blockquote";

// The value of the unit mark on a part of a response that the reader itself
// found to be the site's; a unit the site adapter names carries the mark
// without a value.
export const FOUND = "found";

export const ELEMENT = 1;
export const TEXT = 3;

/**
 * @typedef {ReturnType<typeof createPage>} Page
 */

/**
 * @param {object} options
 * @param {Document} options.document
 * @param {import("./sites/index.js").Site} options.site
 */
export function createPage({ document, site }) {
  const view = document.defaultView;
  const root = document.documentElement;
  const candidates = [TEXT_BLOCKS, CONTAINERS, "pre", site.extraBlocks].filter(Boolean).join(", ");
  const markable = TEXT_BLOCKS;
  // Units inside a response that keep the site's presentation as a whole.
  const kept = ["pre", site.capsule].filter(Boolean).join(", ");
  // Code and mathematics, with whatever else the site renders as inline code:
  // not words of the sentence when its direction is decided.
  const protectedText = [PROTECTED, site.token].filter(Boolean).join(", ");
  const anyMark = ELEMENT_MARKS.map((name) => `[${name}]`).join(", ");
  // What a response or a message of the reader's own is recognised by when it
  // arrives whole.
  const whole = [site.prose, site.user].filter(Boolean).join(", ") || null;
  // The elements by which the site identifies turns.
  const turns = site.turn ? `${site.turnElement ?? ""}[${site.turn}]` : null;

  // What more than one part reads. Each value is written in one place: the
  // preferences and the time of a change by the reader, the stored places by
  // whichever action was answered with them.
  const state = {
    preferences: null, // null while stopped
    changedAt: 0, // when the document last changed
    // The stored places, by conversation: asked for often, built when they change.
    saved: indexMarks(normalizeMarks(undefined)),
  };

  // Whether an element has a box. Asked without making the browser hand out
  // a list of boxes where it can say so directly.
  const isRendered = (element) =>
    typeof element.checkVisibility === "function" ? element.checkVisibility() : element.getClientRects().length > 0;
  const pause = (ms) => new Promise((resolve) => view.setTimeout(resolve, ms));
  const reading = () => state.preferences !== null && changesPage(state.preferences);
  const theming = () => state.preferences !== null && state.preferences.theme !== "page";

  // The region that holds the conversation shown. A site can keep other
  // conversations in the document, hidden; they are not this one.
  function scopeElement() {
    const found = document.querySelectorAll(site.scope);
    for (const element of found) if (isRendered(element)) return element;
    return found[0] ?? document.body;
  }

  function setMark(element, name, value) {
    if (value === null) {
      if (element.hasAttribute(name)) element.removeAttribute(name);
    } else if (element.getAttribute(name) !== value) {
      element.setAttribute(name, value);
    }
  }

  function removeProperties(element, properties) {
    for (const property of properties) element.style.removeProperty(property);
    if (element.getAttribute("style") === "") element.removeAttribute("style");
  }

  function clearIsland(element) {
    if (!element.hasAttribute(MARK.island)) return;
    if (element.getAttribute(MARK.island).includes("round")) removeProperties(element, [ISLAND_RADIUS]);
    element.removeAttribute(MARK.island);
  }

  function clearMarks(element) {
    if (element.hasAttribute(MARK.mirror)) removeProperties(element, MIRROR_PROPERTIES);
    clearIsland(element);
    for (const name of ELEMENT_MARKS) setMark(element, name, null);
  }

  // Take from an element the marks it carried as a block of reading text,
  // and leave what it may be marked as otherwise (a unit that stays the
  // site's, say).
  function clearBlock(element) {
    if (element.hasAttribute(MARK.mirror)) removeProperties(element, MIRROR_PROPERTIES);
    for (const name of [MARK.dir, MARK.top, MARK.align, MARK.plain, MARK.mirror]) setMark(element, name, null);
  }

  const conversation = () => conversationId(site.conversation, document.location.pathname);

  return {
    document,
    site,
    view,
    root,
    candidates,
    markable,
    kept,
    protectedText,
    anyMark,
    whole,
    turns,
    state,
    isRendered,
    pause,
    reading,
    theming,
    scopeElement,
    setMark,
    removeProperties,
    clearIsland,
    clearMarks,
    clearBlock,
    conversation,
  };
}
