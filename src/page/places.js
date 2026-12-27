// The saved place on the page: the responses it can be in, finding it, showing
// it, and choosing the block to save.

import { blockKind, conversationKey, fingerprint, locatePlace, messageKey } from "../core/index.js";
import { MARK } from "./style.js";

// A saved place that is not on the page yet is looked for again as content
// arrives, at most this often.
const PLACE_RETRY_MS = 500;

// How long the place stays emphasised after Return.
const FLASH_MS = 1800;

// The reading area. A cover lies within COVER_REACH pixels of an edge of the
// scrolling region and takes up at most COVER_SHARE of its height; what is
// read begins SAFE_INSET pixels clear of it. LINE is the least of a block that
// has to be in view for the block to count as there.
const COVER_REACH = 8;
const COVER_SHARE = 0.4;
const SAFE_INSET = 8;
const LINE = 24;

/**
 * @param {import("./page.js").Page} page
 * @param {ReturnType<typeof import("./surface.js").createSurface>} surface
 */
export function createPlaces(page, surface) {
  const { document, site, view, root, markable, kept, turns, state } = page;
  const { isRendered, scopeElement, setMark, conversation } = page;
  const { isReadingText, ownsProse, partsOf } = surface;

  let place = null; // { key, element, quality } while the saved place is shown
  let placeLookedAt = 0;
  let placeTimer = null;
  let flashTimer = null;
  const turnKeys = new WeakMap(); // turn element -> { value, key }

  // The region that scrolls the conversation.
  function scrollerElement() {
    const scope = scopeElement();
    if (site.scroller) {
      const named = scope.closest(site.scroller) ?? [...scope.querySelectorAll(site.scroller)].find(isRendered);
      if (named) return named;
    }
    const from = (site.prose && scope.querySelector(site.prose)) || scope;
    for (let element = from.parentElement; element && element !== document.body && element !== root; element = element.parentElement) {
      const overflow = view.getComputedStyle(element).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && element.scrollHeight > element.clientHeight + 1) return element;
    }
    return document.scrollingElement ?? root;
  }

  // The conversation's scrolling region in one coordinate system. A site can
  // lay the conversation out from its end (a reversed flex column); the
  // browser then counts scrollTop from 0 at the end into negative numbers
  // towards the beginning, and a positive value does nothing. Here a position
  // is always the distance from the beginning of the conversation, whichever
  // way the site lays it out.
  function scrolling(scroller) {
    const style = view.getComputedStyle(scroller);
    const reversed =
      scroller.scrollTop < -0.5 || (style.display.includes("flex") && style.flexDirection === "column-reverse");
    const range = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const start = () => (reversed ? -range() : 0);
    return {
      range,
      get offset() {
        return scroller.scrollTop - start();
      },
      moveTo(offset) {
        scroller.scrollTop = start() + Math.min(range(), Math.max(0, offset));
      },
      moveBy(distance, behavior = "auto") {
        scroller.scrollBy({ top: distance, behavior });
      },
    };
  }

  // The part of the window in which the conversation can be read clearly: the
  // scrolling region, less whatever the site keeps over its top and bottom
  // edges, less a small inset. A cover is found from the page's geometry, not
  // by asking what a pointer would hit: a header can lie over the text and let
  // the pointer through. A cover is a positioned element that lies across an
  // edge of the region, is a good part of its width and a small part of its
  // height, and does not scroll with the conversation. Something painted
  // behind the text can be taken for one; the only cost is a place a little
  // further down.
  //
  // What a response or a message of the reader's own holds scrolls with the
  // conversation and covers nothing, and a conversation the site keeps hidden
  // is not on screen: none of that is measured. That leaves the application
  // around the conversation, a small part of the document, so the browser is
  // asked for few boxes however long the conversation is.
  function readingArea() {
    const scroller = scrollerElement();
    const page = scroller === (document.scrollingElement ?? root);
    const frame = page
      ? { top: 0, bottom: view.innerHeight, left: 0, right: view.innerWidth }
      : scroller.getBoundingClientRect();
    const edge = { top: Math.max(0, frame.top), bottom: Math.min(view.innerHeight, frame.bottom) };
    const height = edge.bottom - edge.top;
    const width = frame.right - frame.left;
    let top = edge.top;
    let bottom = edge.bottom;
    if (height > 0 && width > 0) {
      const scope = scopeElement();
      const content = [site.prose, site.user].filter(Boolean).join(", ");
      const shell = document.createTreeWalker(document.body, view.NodeFilter.SHOW_ELEMENT, {
        acceptNode(/** @type {Element} */ element) {
          if (content !== "" && element.matches(content)) return view.NodeFilter.FILTER_REJECT;
          if (element !== scope && element.matches(site.scope) && !element.contains(scope)) return view.NodeFilter.FILTER_REJECT;
          return view.NodeFilter.FILTER_ACCEPT;
        },
      });
      for (let element = /** @type {HTMLElement | null} */ (shell.nextNode()); element !== null; element = /** @type {HTMLElement | null} */ (shell.nextNode())) {
        const box = element.getBoundingClientRect();
        if (box.height < 4 || box.height > height * COVER_SHARE || box.width < width * 0.3) continue;
        if (box.right <= frame.left + 16 || box.left >= frame.right - 16) continue;
        const over = box.top <= edge.top + COVER_REACH && box.bottom > top;
        const under = box.bottom >= edge.bottom - COVER_REACH && box.top < bottom;
        if (!over && !under) continue;
        const style = view.getComputedStyle(element);
        const position = style.position;
        if (position !== "fixed" && position !== "sticky" && position !== "absolute") continue;
        if (style.visibility === "hidden" || style.opacity === "0") continue;
        // What is placed in the conversation's own content moves with it.
        if (position === "absolute" && (page || (scroller.contains(element) && element.offsetParent !== scroller))) continue;
        if (over) top = Math.max(top, box.bottom);
        else bottom = Math.min(bottom, box.top);
      }
    }
    return { top: top + SAFE_INSET, bottom: bottom - SAFE_INSET, edge };
  }

  // Larger than a text kept only for screen readers, and not hidden.
  function isReadable(element) {
    if (element.offsetWidth <= 2 || element.offsetHeight <= 2) return false;
    return element.checkVisibility?.({ visibilityProperty: true }) ?? true;
  }

  // The key of the turn that holds a root of response text, where the site
  // identifies turns.
  function turnOf(prose, scope) {
    const turn = turns ? prose.closest(turns) : null;
    if (turn === null || !scope.contains(turn)) return { holder: prose, key: null };
    const value = turn.getAttribute(site.turn);
    let known = turnKeys.get(turn);
    if (known?.value !== value) turnKeys.set(turn, (known = { value, key: messageKey(value) }));
    return { holder: known.key === null ? prose : turn, key: known.key };
  }

  function orderOf(holder) {
    if (!site.order) return null;
    const value = Number.parseInt(holder.closest(`[${site.order}]`)?.getAttribute(site.order) ?? "", 10);
    return Number.isInteger(value) && value >= 0 ? value : null;
  }

  // The responses now on the page, in order. A response is the roots of
  // response text that one turn holds; its blocks are read only when asked for.
  function responses() {
    const scope = scopeElement();
    const found = [];
    if (!site.prose) return found;
    for (const prose of scope.querySelectorAll(site.prose)) {
      if (!ownsProse(prose, scope) || !isRendered(prose)) continue;
      const { holder, key } = turnOf(prose, scope);
      let response = found.at(-1);
      if (response?.holder !== holder) {
        response = {
          holder,
          key,
          ordinal: orderOf(holder),
          roots: [],
          list: null,
          // The blocks a reader reads: paragraph-like elements that hold text
          // and no smaller paragraph-like element, outside every part that
          // stays the site's. Which parts those are is asked of the document
          // here, not of the marks, which are there only while a reading
          // aspect is on.
          get blocks() {
            if (this.list !== null) return this.list;
            this.list = [];
            for (const part of this.roots) {
              const sites = partsOf(part, scope).units.filter((unit) => !unit.matches(kept));
              for (const element of part.querySelectorAll(markable)) {
                if (element.querySelector(markable) !== null || !isReadingText(element, scope)) continue;
                if (sites.some((unit) => unit.contains(element))) continue;
                const f = fingerprint(element.textContent);
                if (f !== null && isReadable(element)) this.list.push({ element, f, t: blockKind(element.localName) });
              }
            }
            return this.list;
          },
        };
        found.push(response);
      }
      response.roots.push(prose);
    }
    return found;
  }

  function hidePlace() {
    if (place === null) return;
    setMark(place.element, MARK.place, null);
    setMark(place.element, MARK.flash, null);
    setMark(place.element, MARK.gutter, null);
    place = null;
  }

  function showPlace(element, quality, key) {
    if (place !== null && place.element !== element) hidePlace();
    setMark(element, MARK.place, quality);
    // A block with a column of its own can reach the edge of the region.
    if (site.blockColumn) setMark(element, MARK.gutter, element.parentElement?.matches(site.prose) ? "" : null);
    place = { key, element, quality };
  }

  // Find the saved place of this conversation on the page as it is now.
  function locate() {
    placeLookedAt = Date.now();
    const id = conversation();
    const key = id === null ? null : conversationKey(site.id, id);
    const record = key === null ? null : (state.saved.byKey.get(key) ?? null);
    if (record === null) {
      hidePlace();
      return { status: id === null ? "nowhere" : "none" };
    }
    const found = responses();
    const answer = locatePlace(record, found);
    if (answer.status !== "exact" && answer.status !== "approximate") {
      hidePlace();
      return { status: answer.status, record };
    }
    const { element } = found[answer.message].blocks[answer.block];
    showPlace(element, answer.status, key);
    return { status: answer.status, element, record };
  }

  // Keep the place shown while content arrives, re-renders or the
  // conversation changes. Costs next to nothing where no place is saved.
  function keepPlace() {
    if (state.preferences === null) return;
    const id = conversation();
    const key = id === null ? null : conversationKey(site.id, id);
    const record = key === null ? null : (state.saved.byKey.get(key) ?? null);
    if (record === null) {
      hidePlace();
      return;
    }
    // A place that was found exactly is still the place only while it is on
    // the page with the text it was saved with.
    const settled =
      place !== null &&
      place.key === key &&
      place.quality === "exact" &&
      place.element.isConnected &&
      fingerprint(place.element.textContent) === record.f;
    if (settled) return;
    const wait = PLACE_RETRY_MS - (Date.now() - placeLookedAt);
    if (wait <= 0) {
      locate();
    } else if (placeTimer === null) {
      placeTimer = view.setTimeout(() => {
        placeTimer = null;
        keepPlace();
      }, wait);
    }
  }

  // Whether a point of a block is the block's own on screen: nothing that takes
  // the pointer (a menu, a dialog) lies over it there.
  function shows(element, x, y) {
    const hit = document.elementFromPoint(Math.min(view.innerWidth - 1, Math.max(0, x)), y);
    return hit !== null && element.contains(hit);
  }

  // Whether a block begins clearly in the reading area: its first line is
  // below whatever covers the top, and at least a line of it is above the
  // bottom.
  function beginsIn(area, box) {
    return box.top >= area.top - 0.5 && box.top <= area.bottom - Math.min(box.height, LINE);
  }

  // The block to save. A selection in view says exactly which: the readable
  // block that holds it. Without one it is the first readable block that
  // begins clearly in the reading area, so the reader sees all of what was
  // saved; a block that merely reaches into view from above, under the site's
  // header, is passed over. Only where no block begins in view (one long
  // paragraph fills the screen) is it the block being read at the top. Nothing
  // is guessed about where the reader is looking.
  function blockToSave(found) {
    const area = readingArea();
    const inSight = (box) => box.bottom > area.edge.top + 1 && box.top < area.edge.bottom - 1;

    const selection = document.getSelection?.();
    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      for (const response of found) {
        if (!response.roots.some((part) => range.intersectsNode(part))) continue;
        const index = response.blocks.findIndex(({ element }) => range.intersectsNode(element));
        if (index !== -1 && inSight(response.blocks[index].element.getBoundingClientRect())) return { response, index };
      }
    }

    let reading = null;
    for (const response of found) {
      if (!response.roots.some((part) => inSight(part.getBoundingClientRect()))) continue;
      for (const [index, { element }] of response.blocks.entries()) {
        const box = element.getBoundingClientRect();
        if (!inSight(box)) continue;
        const x = box.left + box.width / 2;
        if (beginsIn(area, box) && shows(element, x, box.top + Math.min(box.height / 2, 10))) return { response, index };
        const fills = box.top < area.top && box.bottom > area.top + LINE;
        if (reading === null && fills && shows(element, x, area.top + LINE / 2)) reading = { response, index };
      }
    }
    return reading;
  }

  // Where a block is along the conversation, from 0 to 1.
  function positionOf(element) {
    const scroller = scrollerElement();
    if (!(scroller.scrollHeight > 0)) return 0;
    const frame = scroller === (document.scrollingElement ?? root) ? 0 : scroller.getBoundingClientRect().top;
    return (element.getBoundingClientRect().top - frame + scrolling(scroller).offset) / scroller.scrollHeight;
  }

  function flash(element) {
    if (flashTimer !== null) view.clearTimeout(flashTimer);
    for (const other of document.querySelectorAll(`[${MARK.flash}]`)) if (other !== element) setMark(other, MARK.flash, null);
    setMark(element, MARK.flash, "");
    flashTimer = view.setTimeout(() => {
      flashTimer = null;
      setMark(element, MARK.flash, null);
    }, FLASH_MS);
  }

  /** The place is looked for again at once when it is next asked for. */
  function lookAgain() {
    placeLookedAt = 0;
  }

  function forget() {
    for (const pendingTimer of [placeTimer, flashTimer]) if (pendingTimer !== null) view.clearTimeout(pendingTimer);
    placeTimer = null;
    flashTimer = null;
    place = null;
  }

  return {
    shown: () => place,
    scrollerElement,
    scrolling,
    readingArea,
    responses,
    beginsIn,
    blockToSave,
    positionOf,
    locate,
    keepPlace,
    hidePlace,
    flash,
    lookAgain,
    forget,
  };
}
