// Text width: how wide a response's text is set.
//
// Narrow needs nothing of the page: the text is set narrower where it stands.
// Wide and Full go beyond the column the site made, on both sides evenly, and
// only as far as there is room: up to whatever around the text would cut it
// off (the region that scrolls, a sidebar beside it) less a margin. The room
// is measured, once for the conversation, and measured again when the space
// around the text changes. Only the roots of response text are ever widened;
// the column itself, the reader's own messages, the composer and every
// control stay where the site put them.
//
// The room is one custom property on the root element. A root whose place is
// not the conversation's column (text inside a card, say) is noted and keeps
// the site's width.
//
// On a site where the root already spans the region and each block in it is
// set in a column of its own (the adapter's `blockColumn`), nothing is
// measured: the blocks are set wider or narrower where they stand, and the
// one custom property is the site's own width of them.

import { COLUMN_PROPERTY, MARK, ROOM_PROPERTY } from "./style.js";

// Kept free at each side of the text: a site sets a table up to 40 pixels
// wider than its text on each side, and that has to fit as well.
const MARGIN = 44;

// How far two columns may lie apart and still be the same one.
const SAME = 2;

/** @param {import("./page.js").Page} page */
export function createColumn(page) {
  const { document, view, root, site, state, isRendered, setMark, removeProperties } = page;

  let fresh = false; // a root was marked that is not measured yet
  /** @type {ResizeObserver | null} */
  let watcher = null; // follows the space around the text
  let watched = [];

  const widening = () => state.preferences !== null && (state.preferences.width === "wide" || state.preferences.width === "full");

  // A larger text would widen a block with a widest width of its own as well.
  const resizing = () => state.preferences !== null && (state.preferences.width !== "page" || state.preferences.size !== "page");

  // Give a root of response text the mark its width is set by, or take it
  // away. Nothing is measured: a response that arrives is laid out with the
  // room already known.
  function setColumn(element, ours) {
    if (site.blockColumn) {
      setMark(element, MARK.column, ours && resizing() ? "blocks" : null);
    } else if (!ours || state.preferences.width === "page") {
      setMark(element, MARK.column, null);
    } else if (!element.hasAttribute(MARK.column)) {
      setMark(element, MARK.column, "");
      fresh = true;
    }
  }

  // Where the content of an element lies.
  function contentOf(element) {
    const style = view.getComputedStyle(element);
    const left = element.getBoundingClientRect().left + element.clientLeft + parseFloat(style.paddingLeft);
    const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { width, middle: left + width / 2 };
  }

  // The space an element's descendants are seen in: inside every ancestor
  // that cuts off what reaches beyond it.
  function spaceOf(element) {
    let left = 0;
    let right = document.documentElement.clientWidth;
    let nearest = null;
    for (let node = element; node !== null && node !== root; node = node.parentElement) {
      const style = view.getComputedStyle(node);
      const cuts = style.overflowX !== "visible" || /paint|content|strict/.test(style.contain) || (style.contentVisibility ?? "visible") !== "visible";
      if (!cuts || node === document.body) continue;
      const start = node.getBoundingClientRect().left + node.clientLeft;
      left = Math.max(left, start);
      right = Math.min(right, start + node.clientWidth);
      nearest ??= node;
    }
    return { left, right, nearest };
  }

  // Measure the room for the conversation's column. All is read before
  // anything is written.
  function measureColumn(scope) {
    fresh = false;
    if (site.blockColumn) {
      if (!resizing()) forget();
      else if (root.style.getPropertyValue(COLUMN_PROPERTY) === "") root.style.setProperty(COLUMN_PROPERTY, site.blockColumn);
      return;
    }
    if (!widening()) {
      forget();
      return;
    }
    const roots = [...scope.querySelectorAll(`[${MARK.column}]`)].filter((element) => isRendered(element));
    if (roots.length === 0) return;
    const holders = roots.map((element) => ({ element, holder: element.parentElement, ...contentOf(element.parentElement) }));
    const column = holders.reduce((widest, one) => (one.width > widest.width ? one : widest));
    const space = spaceOf(column.holder);
    const room = Math.max(0, Math.floor(2 * (Math.min(column.middle - space.left, space.right - column.middle) - MARGIN)));
    for (const { element, width, middle } of holders) {
      const inColumn = Math.abs(width - column.width) <= SAME && Math.abs(middle - column.middle) <= SAME;
      setMark(element, MARK.column, inColumn ? "" : "own");
    }
    const value = `${room}px`;
    if (root.style.getPropertyValue(ROOM_PROPERTY) !== value) root.style.setProperty(ROOM_PROPERTY, value);
    follow([column.holder, space.nearest ?? document.body]);
  }

  // The browser says when the space around the text changes (a window made
  // smaller, a sidebar opened). It says so once, too, when it starts.
  function follow(elements) {
    if (watcher !== null && elements.every((element, index) => element === watched[index])) return;
    watcher?.disconnect();
    watcher = new view.ResizeObserver(() => {
      if (widening() && watched[0].isConnected) measureColumn(page.scopeElement());
    });
    watched = elements;
    for (const element of new Set(elements)) watcher.observe(element);
  }

  /** Measure if a root of response text was marked since the last time. */
  function examineColumn(scope) {
    if (fresh) measureColumn(scope);
  }

  /** Stop following the space around the text and forget the room. */
  function forget() {
    watcher?.disconnect();
    watcher = null;
    watched = [];
    fresh = false;
    removeProperties(root, [ROOM_PROPERTY, COLUMN_PROPERTY]);
  }

  return { setColumn, measureColumn, examineColumn, forget };
}
