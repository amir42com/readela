// Reading surface: what in a response is Readela's and what stays the site's.
//
// Ownership under a reading theme. The application shell and the reader's
// own messages are the site's. The roots of a response's text, which the
// site adapter names, are Readela's: they become the reading surface. Inside
// a surface, reading blocks are reading text; a wrapper that only holds
// reading blocks (around a table, say) is part of the surface; everything
// else is a unit that stays the site's, whole: a code block, a card, a
// grid of figures, a chart, a poll, and anything Readela does not know.
// Such a unit is never coloured in part. Where the adapter recognises no
// root, nothing is coloured.

import { colourAlpha } from "../core/index.js";
import { FOUND, TEXT } from "./page.js";
import { FLOWING, ISLAND_RADIUS, MARK, PROTECTED, SITE_PROPERTIES } from "./style.js";

// Somewhere to type. A response that holds one outside a part that stays the
// site's is never a reading surface.
const TYPING = 'form, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

// A part of a response that holds one of these is an application of its own,
// not text in a wrapper, and keeps the site's presentation as a whole.
const RICH = `iframe, canvas, video, audio, object, embed, ${TYPING}`;

// What a unit can hold that is drawn, not written. One at least this many
// pixels each way is a drawing (a chart, a diagram), made for the ground the
// site puts it on; a smaller one is an icon. Only the first few are measured.
const DRAWN = "svg, canvas, img";
const DRAWING_SIDE = 48;
const DRAWINGS_MEASURED = 12;

/**
 * @param {import("./page.js").Page} page
 * @param {ReturnType<typeof import("./column.js").createColumn>} column
 */
export function createSurface(page, column) {
  const { document, site, view, root, candidates, kept, anyMark, state } = page;
  const { theming, scopeElement, setMark, removeProperties, clearIsland, clearMarks } = page;

  let siteWatcher = null; // follows the site's own theme while a reading theme is on
  let freshIslands = []; // kept units marked in this pass and not yet examined

  // Whether an element is reading text by where it stands: in the
  // conversation shown, outside everything that is never touched, outside a
  // unit the adapter names, and neither code nor mathematics.
  function isReadingText(element, scope) {
    if (!scope.contains(element) || element.closest(site.exclude)) return false;
    if (site.within && !element.closest(site.within)) return false;
    if (element.matches("pre")) return !element.parentElement?.closest(PROTECTED);
    // Text inside a unit the site presents as a whole is not reading text.
    if (site.capsule && element.closest(site.capsule)) return false;
    return !element.closest(PROTECTED);
  }

  // The site's own background and text colour around the conversation, for the
  // parts of a response that keep the site's presentation under a theme.
  function measureSite(scope = scopeElement()) {
    // Where nothing behind the conversation is painted, the browser's own
    // page colour is what shows.
    let surface = "Canvas";
    for (let element = scope; element; element = element.parentElement) {
      const colour = view.getComputedStyle(element).backgroundColor;
      if (colourAlpha(colour) === 1) {
        surface = colour;
        break;
      }
    }
    const values = { [SITE_PROPERTIES.surface]: surface, [SITE_PROPERTIES.text]: view.getComputedStyle(scope).color };
    for (const [property, value] of Object.entries(values)) {
      if (root.style.getPropertyValue(property) !== value) root.style.setProperty(property, value);
    }
  }

  // The site's own font around the conversation, for a unit inside reading
  // text that keeps the site's presentation while Readela Sans is on. The
  // conversation region itself is never given a font, so what is read is the
  // site's.
  function measureFont(scope = scopeElement()) {
    if (state.preferences.font === "page") {
      if (root.style.getPropertyValue(SITE_PROPERTIES.font) !== "") removeProperties(root, [SITE_PROPERTIES.font]);
      return;
    }
    const value = view.getComputedStyle(scope).fontFamily;
    if (root.style.getPropertyValue(SITE_PROPERTIES.font) !== value) root.style.setProperty(SITE_PROPERTIES.font, value);
  }

  // Whether `element` holds something matching `selector` that is not shut
  // inside a unit that stays the site's as a whole.
  function holdsOutsideUnits(element, selector) {
    for (const found of element.querySelectorAll(selector)) {
      const unit = found.closest(kept);
      if (unit === null || unit === element || !element.contains(unit)) return true;
    }
    return false;
  }

  // Whether an element carries text of its own, outside its child elements.
  function hasOwnText(element) {
    for (const node of element.childNodes) {
      if (node.nodeType === TEXT && node.data.trim() !== "") return true;
    }
    return false;
  }

  // Whether an element is nothing but the frame around one unit the adapter
  // names, on a site that sets each block in a column of its own by its frame:
  // the space the frame leaves beside the unit is the response's.
  function onlyWrapsUnit(element) {
    if (!site.blockColumn) return false;
    let node = element;
    while (node.childElementCount === 1 && !hasOwnText(node)) {
      node = node.firstElementChild;
      if (node.matches(site.capsule)) return true;
    }
    return false;
  }

  // Whether `element`, a root of response text by the adapter's word, is one
  // Readela may own: inside the conversation shown, outside everything that is
  // never touched (somewhere to type included), and neither in nor around a
  // message of the reader's own. Somewhere to type inside a response (a draft
  // the site lets the reader edit in place, a poll) does not make the whole
  // response the site's: it is a part of it that stays the site's, see
  // `partsOf`.
  function ownsProse(element, scope) {
    if (element === scope || !scope.contains(element) || element.closest(site.exclude)) return false;
    if (element.parentElement?.closest(site.prose)) return false; // part of the root around it
    return !(site.user && (element.closest(site.user) || element.querySelector(site.user)));
  }

  // The corner radii of an element as one `border-radius` value, or null when
  // every corner is square.
  function cornerRadii(style) {
    const corners = [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].map((corner) => corner.split(" "));
    if (corners.every((corner) => corner.every((part) => parseFloat(part) === 0))) return null;
    const across = corners.map((corner) => corner[0]).join(" ");
    const down = corners.map((corner) => corner[1] ?? corner[0]).join(" ");
    return across === down ? across : `${across} / ${down}`;
  }

  // What a kept part of a response is made of: the element itself, or the
  // element it wraps exactly, whichever first has a background or rounded
  // corners of its own. Read before Readela colours anything here.
  function unitIn(element) {
    const frame = element.getBoundingClientRect();
    const same = (box) =>
      ["left", "right", "top", "bottom"].every((side) => Math.abs(box[side] - frame[side]) <= 1.5);
    for (let node = element, depth = 0; node !== null && depth < 4; node = node.firstElementChild, depth += 1) {
      if (depth > 0 && !same(node.getBoundingClientRect())) return null;
      const style = view.getComputedStyle(node);
      const radius = cornerRadii(style);
      const alpha = colourAlpha(style.backgroundColor);
      if (alpha > 0 || radius !== null) return { opaque: alpha === 1, tinted: alpha > 0 && alpha < 1, radius };
    }
    return null;
  }

  // Whether an element shows text of any kind, the labels of controls included.
  function showsText(element) {
    const walker = document.createTreeWalker(element, view.NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (/** @type {Text} */ (walker.currentNode).data.trim() !== "") return true;
    }
    return false;
  }

  // Whether a unit shows something made to be seen on the site's own ground:
  // text, or a drawing.
  function madeForSite(element) {
    if (showsText(element)) return true;
    const drawn = element.matches(DRAWN) ? [element] : element.querySelectorAll(DRAWN);
    for (let index = 0; index < drawn.length && index < DRAWINGS_MEASURED; index += 1) {
      const box = drawn[index].getBoundingClientRect();
      if (box.width >= DRAWING_SIDE && box.height >= DRAWING_SIDE) return true;
    }
    return false;
  }

  // A unit that stays the site's, with a note of what it needs for that. One
  // that brings an opaque background of its own needs nothing behind it, and
  // neither does one that shows nothing but icons (a row of controls). Any
  // other gets the site's own background behind it ("surface"), in the unit's
  // own shape where that is rounded ("round"): one that shows text, a
  // control's label included; one that holds a drawing, whose lines and
  // labels were made for that background, also where it is an image with a
  // clear ground; and one with a see-through tint of its own (a divider),
  // which is a colour only against it. What kind of thing the unit is, is not
  // asked, so one Readela has never seen is treated like one it has. A unit
  // whose text takes its colour from around it would take the theme's, and
  // keeps the site's instead ("text"); one that sets a colour of its own
  // keeps that.
  //
  // A unit is marked when it is first seen and examined afterwards, with every
  // other unit seen in the same pass: reading a unit's own box and colours
  // makes the browser lay the page out, and it should do so once for all of
  // them, not once for each between two writes.
  //
  // Until it is examined, a unit that shows text stands on the site's own
  // ground in the site's own text colour, both measured long before: text made
  // for the site's ground is then readable from the first frame the browser
  // paints, whatever the reading theme. Nothing is measured for that.
  function markIsland(element) {
    if (element.hasAttribute(MARK.island)) return; // examined when it was first seen
    element.setAttribute(MARK.island, showsText(element) ? "surface text" : "");
    freshIslands.push(element);
  }

  function examineIslands() {
    if (freshIslands.length === 0) return;
    const fresh = [...new Set(freshIslands)].filter((element) => element.isConnected && element.hasAttribute(MARK.island));
    freshIslands = [];
    // What a unit was given for its first frame is taken off again, so that
    // no rule of Readela's is in the way when its own colours are read.
    for (const element of fresh) setMark(element, MARK.island, "");
    // Everything is read before anything more is written.
    const noted = fresh
      .map((element) => {
        const needs = [];
        let radius = null;
        const unit = unitIn(element);
        if (!unit?.opaque && (unit?.tinted || madeForSite(element))) {
          needs.push("surface");
          if (unit?.radius) {
            radius = unit.radius;
            needs.push("round");
          }
        }
        const around = element.parentElement;
        if (around && view.getComputedStyle(element).color === view.getComputedStyle(around).color) needs.push("text");
        return { element, needs, radius };
      });
    for (const { element, needs, radius } of noted) {
      if (radius !== null) element.style.setProperty(ISLAND_RADIUS, radius);
      setMark(element, MARK.island, needs.join(" "));
    }
  }

  // What a root of response text is made of, by its structure alone. This is
  // the one decision of what in a response is Readela's and what stays the
  // site's; colour, direction, typography and the places a bookmark can be
  // saved at all follow it.
  //
  //   - a reading block standing in the root is reading text; a unit inside
  //     it (a code block in a list item) stays the site's;
  //   - a wrapper that holds reading blocks and no text but theirs is part of
  //     the surface (`inner`), and is looked into in the same way;
  //   - everything else is a unit that stays the site's, whole (`units`): one
  //     the adapter names, and any other, whatever it is. A wrapper that
  //     holds reading blocks together with something that is an application
  //     of its own (a field to type in, a frame, a canvas) is such a unit, so
  //     a card with its labels and its form is never taken apart; unless it
  //     holds all the reading text there is where it stands, which makes it
  //     the response's own structure and not a part among others. What stays
  //     the site's is then the part of it that holds no reading text.
  //
  // Only the document is read: nothing is measured, nothing is written, and
  // no mark of Readela's is asked for, so the answer is the same whatever is
  // switched on.
  function partsOf(sheet, scope) {
    const inner = [];
    const units = [];
    const walk = (container) => {
      for (const child of container.children) {
        const kind = partKind(child, container, scope);
        if (kind === "unit") {
          units.push(child);
        } else if (kind === "text") {
          for (const unit of child.querySelectorAll(kept)) {
            const outer = unit.parentElement.closest(kept);
            if (!(outer && child.contains(outer))) units.push(unit);
          }
        } else if (kind === "inner") {
          inner.push(child);
          walk(child);
        }
      }
    };
    walk(sheet);
    return { inner, units };
  }

  // What one child of a root of response text, or of a wrapper that is part
  // of one, is: reading text, a wrapper of it ("inner"), something that only
  // flows with it, or a unit that stays the site's. See `partsOf`.
  function partKind(child, container, scope) {
    if (child.matches(kept)) return "unit";
    if (child.matches(candidates) && isReadingText(child, scope)) return "text";
    if (child.matches(FLOWING)) return "flow";
    const reads = (element) => !element.matches("pre") && isReadingText(element, scope);
    const blocksIn = (element) => [...element.querySelectorAll(candidates)].filter(reads).length;
    let holdsBlocks = false;
    for (const found of child.querySelectorAll(candidates)) {
      if (!reads(found)) continue;
      holdsBlocks = true;
      break;
    }
    if (!holdsBlocks) return onlyWrapsUnit(child) ? "inner" : "unit";
    if (hasOwnText(child)) return "unit";
    return !holdsOutsideUnits(child, RICH) || blocksIn(child) === blocksIn(container) ? "inner" : "unit";
  }

  // Mark a root of response text after `partsOf`. With a reading theme on it
  // becomes the reading surface and its units are kept as the site made them;
  // without one only the units the reader found itself are noted, so nothing
  // in them is taken for reading text. Returns the elements that were such
  // units until now and are reading text again.
  function markSurface(sheet, scope) {
    const themed = theming();
    const { inner, units } = partsOf(sheet, scope);
    const surface = new Set([sheet, ...inner]);
    const sites = new Set(units);
    const released = [];
    for (const element of surface) {
      clearIsland(element);
      setMark(element, MARK.sheet, themed ? (element === sheet ? "" : "inner") : null);
    }
    for (const element of units) {
      setMark(element, MARK.sheet, null);
      // A unit the adapter does not name is noted as the site's where it
      // holds anything that could be taken for reading text; one that holds
      // nothing of the kind needs no note and gets none.
      const noted = element.getAttribute(MARK.unit) === FOUND;
      const holds = !element.matches(kept) && element.querySelector(candidates) !== null;
      if (holds && !noted) {
        // Found to be the site's now: what was marked in it as reading text
        // is that no longer.
        for (const inside of element.querySelectorAll(anyMark)) clearMarks(inside);
        setMark(element, MARK.unit, FOUND);
      } else if (!holds && noted) {
        setMark(element, MARK.unit, null);
      }
      if (themed) markIsland(element);
      else clearIsland(element);
    }
    for (const element of sheet.querySelectorAll(`[${MARK.sheet}], [${MARK.island}], [${MARK.unit}="${FOUND}"]`)) {
      if (sites.has(element)) continue;
      if (!surface.has(element)) {
        clearIsland(element);
        setMark(element, MARK.sheet, null);
      }
      if (element.getAttribute(MARK.unit) === FOUND) {
        setMark(element, MARK.unit, null);
        released.push(element);
      }
    }
    return released;
  }

  function unmarkSurface(sheet) {
    column.setColumn(sheet, false);
    const marked = `[${MARK.sheet}], [${MARK.island}], [${MARK.unit}="${FOUND}"]`;
    for (const element of [sheet, ...sheet.querySelectorAll(marked)]) {
      clearIsland(element);
      setMark(element, MARK.sheet, null);
      if (element.getAttribute(MARK.unit) === FOUND) setMark(element, MARK.unit, null);
    }
  }

  // Bring the roots of response text in and around `tree` up to date.
  // Returns the elements whose content is reading text again.
  function markSurfaces(tree, scope) {
    const released = [];
    if (!site.prose) return released;
    // A root inside another root is part of it.
    const outermost = (element) => {
      let found = element;
      for (let outer = element; outer; outer = outer.parentElement?.closest(site.prose)) found = outer;
      return found;
    };
    const roots = new Set();
    const around = tree.closest(site.prose);
    if (around) roots.add(outermost(around));
    for (const element of tree.querySelectorAll(site.prose)) roots.add(outermost(element));
    const marked = [...tree.querySelectorAll(`[${MARK.sheet}=""]`)];
    for (const sheet of marked) if (!roots.has(sheet)) unmarkSurface(sheet);
    for (const element of tree.querySelectorAll(`[${MARK.column}]`)) if (!roots.has(element)) column.setColumn(element, false);
    for (const sheet of roots) {
      if (ownsProse(sheet, scope)) {
        column.setColumn(sheet, true);
        released.push(...markSurface(sheet, scope));
      } else {
        unmarkSurface(sheet);
      }
    }
    return released;
  }

  // The site can change its own theme without touching the conversation: by
  // an attribute on the root element, or by following the system's light or
  // dark setting. Either is followed while a reading theme is on, and only then.
  function watchSite() {
    if (theming() === (siteWatcher !== null)) return;
    if (siteWatcher !== null) {
      siteWatcher.stop();
      siteWatcher = null;
      return;
    }
    // Either way the conversation region is measured: an event of the
    // browser's is not the region, and is not handed on as one.
    const measure = () => measureSite();
    const attributes = new view.MutationObserver(measure);
    attributes.observe(root, { attributes: true });
    const scheme = view.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", measure);
    siteWatcher = {
      stop() {
        attributes.disconnect();
        scheme.removeEventListener("change", measure);
      },
    };
  }

  /** Forget the units that wait to be examined. */
  function forget() {
    freshIslands = [];
  }

  return {
    isReadingText,
    ownsProse,
    partsOf,
    partKind,
    markSurfaces,
    markIsland,
    examineIslands,
    measureSite,
    measureFont,
    watchSite,
    forget,
  };
}
