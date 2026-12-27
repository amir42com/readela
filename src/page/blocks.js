// Blocks: the direction, alignment and mirroring of each piece of reading text.

import { isAddressText, isLeftToRightText, measureScripts, resolveDirection } from "../core/index.js";
import { CONTAINERS, FOUND, LISTS, TEXT } from "./page.js";
import { MARK, TEXT_BLOCKS } from "./style.js";

const MIRRORED = "ul, ol, blockquote";

// What takes the direction of the list or the table it is in.
const IN_UNIT = "li, th, td, caption";

// Elements whose boundaries separate words when text is gathered.
const WORD_BOUNDARIES = `${TEXT_BLOCKS}, div, br, tr, hr`;

/**
 * @param {import("./page.js").Page} page
 * @param {ReturnType<typeof import("./surface.js").createSurface>} surface
 */
export function createBlocks(page, surface) {
  const { document, site, view, root, candidates, protectedText, state } = page;
  const { scopeElement, setMark, clearBlock } = page;
  const { isReadingText, markSurfaces } = surface;

  let mirrorChecked = new WeakSet(); // lists and quotations already examined for mirroring
  let freshBlocks = []; // blocks given a direction in this pass, whose alignment is not yet examined
  let freshPlain = new Set(); // items and cells found to hold left-to-right text only, not yet examined
  let held = []; // ... and examined, with the side each is held to, not yet marked

  // Text of an element for measurement. Subtrees matching `skip` are left out.
  function textOf(element, skip) {
    // Most blocks hold nothing that is left out and nothing that separates
    // words: their text is then what the browser gives for them, in one piece.
    if (element.querySelector(`${skip}, ${WORD_BOUNDARIES}`) === null) return element.textContent;
    const walker = document.createTreeWalker(element, view.NodeFilter.SHOW_ELEMENT | view.NodeFilter.SHOW_TEXT, {
      acceptNode(/** @type {any} */ node) {
        if (node.nodeType === TEXT) return view.NodeFilter.FILTER_ACCEPT;
        if (node.matches(skip)) return view.NodeFilter.FILTER_REJECT;
        return node.matches(WORD_BOUNDARIES) ? view.NodeFilter.FILTER_ACCEPT : view.NodeFilter.FILTER_SKIP;
      },
    });
    let text = "";
    while (walker.nextNode()) text += walker.currentNode.nodeType === TEXT ? /** @type {Text} */ (walker.currentNode).data : " ";
    return text;
  }

  // Direction used when a block has no words of its own: the enclosing marked
  // container, otherwise the nearest marked block before it.
  function contextFor(element) {
    const container = element.parentElement?.closest(`[${MARK.dir}]`);
    if (container) return container.getAttribute(MARK.dir);
    let sibling = element.previousElementSibling;
    for (let steps = 0; sibling && steps < 8; steps += 1, sibling = sibling.previousElementSibling) {
      const direction = sibling.getAttribute(MARK.dir);
      if (direction) return direction;
    }
    return null;
  }

  function directionFor(element) {
    if (state.preferences.direction === "page" || element.matches("pre")) return null;

    // A list presents as one unit so markers, indentation and item text agree;
    // a table likewise, so its column order and cell text agree.
    if (element.matches("li")) return element.parentElement?.closest(LISTS)?.getAttribute(MARK.dir) ?? null;
    if (element.matches("th, td, caption")) return element.closest("table")?.getAttribute(MARK.dir) ?? null;

    let skip = protectedText;
    if (element.matches(LISTS)) {
      skip = `${protectedText}, ${LISTS}`; // nested lists decide for themselves
    } else if (!element.matches(CONTAINERS)) {
      const owner = element.parentElement?.closest("li, th, td, blockquote");
      if (owner && !owner.matches("blockquote")) return owner.getAttribute(MARK.dir);
    }

    /** @type {{ rtl: number, ltr: number }} */
    let counts = measureScripts(textOf(element, skip));
    const context = contextFor(element);
    const auto = state.preferences.direction === "auto";
    let parts = null;
    let head = null;
    if (element.matches(LISTS)) {
      // A list with fewer right-to-left words than left-to-right is decided
      // by its items, each a sentence of its own; and so is one with none in
      // a right-to-left text, which can be a list of names and terms.
      if (auto && counts.ltr > counts.rtl && (counts.rtl > 0 || context === "rtl")) {
        parts = [...element.children].filter((item) => item.matches("li")).map((item) => measureScripts(textOf(item, skip)));
      }
    } else if (element.matches(CONTAINERS)) {
      // A table or a quotation is not one sentence: its words decide, not
      // which of them happens to stand first or last.
      counts = { rtl: counts.rtl, ltr: counts.ltr };
      if (auto && element.matches("table") && counts.rtl > 0 && counts.ltr > counts.rtl) {
        const headings = [...element.querySelectorAll("thead th, thead td")];
        if (headings.length > 0) head = measureScripts(headings.map((cell) => textOf(cell, skip)).join(" "));
      }
    }
    return resolveDirection({ counts, mode: state.preferences.direction, context, parts, head });
  }

  // Whether a block takes a right-to-left direction from its list or table
  // while its own text is left-to-right only. The innermost block that holds
  // the text says it; code in it keeps its own order in any case.
  function isPlain(element, direction) {
    if (direction !== "rtl" || state.preferences.direction !== "auto") return false;
    if (element.matches(CONTAINERS) || element.closest(IN_UNIT) === null) return false;
    // Most items and cells hold text and nothing else.
    if (element.firstElementChild === null) return isLeftToRightText(element.textContent);
    return element.querySelector(candidates) === null && isLeftToRightText(textOf(element, protectedText));
  }

  // ... and outside every part of a response found to be the site's (see
  // `partsOf`): such a part takes no direction, font or size, and holds no
  // place to save.
  function isEligible(element, scope) {
    return isReadingText(element, scope) && element.closest(`[${MARK.unit}="${FOUND}"]`) === null;
  }

  // The page pinned the text to the physical side opposite the reading start.
  function needsStartAlignment(element, direction) {
    if (element.hasAttribute("align") || (element.hasAttribute("style") && element.style.textAlign)) return false;
    const align = view.getComputedStyle(element).textAlign;
    return direction === "rtl" ? align === "left" : align === "right";
  }

  // An item or a cell with left-to-right text only is ordered by its own text
  // (MARK.plain), and its line then begins at the left. Where its text stands
  // at the beginning of a line it is held to the side its list or table reads
  // from. One the page centres stays centred, and justified text is left as
  // it is.
  function sideFor(element, startAligned) {
    const align = startAligned ? "start" : view.getComputedStyle(element).textAlign;
    if (align === "justify" || align === "end") return null;
    return align === "start" ? "right" : "";
  }

  // Spacing and border of an element on each physical side, as laid out now.
  function sideLayout(element) {
    const style = view.getComputedStyle(element);
    const side = (name) => ({
      padding: style[`padding${name}`],
      margin: style[`margin${name}`],
      border: `${style[`border${name}Width`]} ${style[`border${name}Style`]} ${style[`border${name}Color`]}`,
    });
    return { Left: side("Left"), Right: side("Right") };
  }

  // A list or quotation whose direction differs from the page's needs its
  // indentation and border on the other side. Where the page describes them
  // with logical properties they move by themselves. Where it pins them to a
  // physical side they do not: the layout is then identical under both
  // directions, and this returns it re-expressed on logical sides. Returns
  // null when nothing has to be mirrored.
  //
  // `ours` is the element's layout under its own direction and `pages` its
  // layout under the page's.
  function mirrorFor(ours, pages, pageDirection) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(ours, pages) || same(pages.Left, pages.Right)) return null;

    const [start, end] = pageDirection === "rtl" ? [pages.Right, pages.Left] : [pages.Left, pages.Right];
    return {
      "--readela-padding-start": start.padding,
      "--readela-padding-end": end.padding,
      "--readela-margin-start": start.margin,
      "--readela-margin-end": end.margin,
      "--readela-border-start": start.border,
      "--readela-border-end": end.border,
    };
  }

  // Mark the blocks in and under `tree`. Only the document is read and only
  // marks are written: nothing here makes the browser style or lay out the
  // page. `scope` is the conversation region, found once for a pass over
  // several trees.
  function processTree(tree, scope = scopeElement()) {
    // First what is the site's in the responses here, with or without a
    // reading theme: a block inside such a part is not reading text. What
    // was such a part until now and is not any more is marked with the rest.
    const released = markSurfaces(tree, scope);
    const elements = tree.matches(candidates) ? [tree] : [];
    elements.push(...tree.querySelectorAll(candidates));
    for (const element of released) {
      if (!tree.contains(element)) elements.push(...element.querySelectorAll(candidates));
    }

    // Writes first, in document order, so each block can read its ancestors' marks.
    const marked = [];
    for (const element of elements) {
      if (!isEligible(element, scope)) {
        clearBlock(element);
        continue;
      }
      const direction = directionFor(element);
      setMark(element, MARK.dir, direction);
      const outermost = !element.parentElement?.closest(`[${MARK.top}]`);
      setMark(element, MARK.top, outermost ? "" : null);
      if (direction !== null) marked.push(element);
      if (!isPlain(element, direction)) setMark(element, MARK.plain, null);
      else if (!element.hasAttribute(MARK.plain)) freshPlain.add(element);
    }

    for (const link of tree.querySelectorAll("a")) {
      const inMarkedBlock = link.closest(`[${MARK.dir}]`) !== null;
      setMark(link, MARK.ltr, inMarkedBlock && isAddressText(link.textContent) ? "" : null);
    }

    // A unit the site presents as a whole keeps its own typography, and what
    // the site renders as inline code without a code element is treated as
    // inline code.
    for (const [selector, mark] of [[site.capsule, MARK.unit], [site.token, MARK.token]]) {
      if (!selector) continue;
      const found = [...tree.querySelectorAll(selector)];
      if (tree.matches(selector)) found.push(tree);
      for (const element of found) {
        const ours =
          scope.contains(element) &&
          !element.closest(site.exclude) &&
          (!site.within || element.closest(site.within) !== null) &&
          // The outermost says it for everything inside it.
          !element.parentElement?.closest(selector);
        setMark(element, mark, ours ? "" : null);
      }
    }

    // Nothing is measured here: see examineBlocks.
    for (const element of marked) freshBlocks.push(element);
  }

  // What has to be read from the browser about the blocks marked since the
  // last time: all of it together, after every mark is written, so the
  // browser works out styles once for all of them.
  function examineBlocks() {
    if (freshBlocks.length === 0) return;
    const marked = [...new Set(freshBlocks)].filter((element) => element.isConnected && element.hasAttribute(MARK.dir));
    freshBlocks = [];
    const plain = freshPlain;
    freshPlain = new Set();

    // Alignment reads, gathered before any further write.
    const misaligned = [];
    const containers = [];
    for (const element of marked) {
      if (element.matches(MIRRORED)) {
        if (!element.hasAttribute(MARK.mirror) && !mirrorChecked.has(element)) containers.push(element);
      } else if (!element.matches("table") && !element.hasAttribute(MARK.align)) {
        if (needsStartAlignment(element, element.getAttribute(MARK.dir))) misaligned.push(element);
      }
      if (plain.has(element) && element.getAttribute(MARK.dir) === "rtl") held.push([element, sideFor(element, misaligned.at(-1) === element)]);
    }
    for (const element of misaligned) setMark(element, MARK.align, "");

    // Last, the mirror check, once per list or quotation that reads against
    // the page's direction. Each is measured under its own direction and under
    // the page's; they are measured together, so the browser works out the
    // styles twice for all of them and not twice for each.
    if (containers.length === 0) return;
    const pageDirection = view.getComputedStyle(root).direction;
    const against = containers.filter((element) => element.getAttribute(MARK.dir) !== pageDirection);
    if (against.length === 0) return;
    const directions = against.map((element) => element.getAttribute(MARK.dir));
    const ours = against.map(sideLayout);
    for (const element of against) setMark(element, MARK.dir, pageDirection);
    const pages = against.map(sideLayout);
    for (const [index, element] of against.entries()) setMark(element, MARK.dir, directions[index]);
    for (const [index, element] of against.entries()) {
      mirrorChecked.add(element);
      const mirror = mirrorFor(ours[index], pages[index], pageDirection);
      if (mirror) applyMirror(element, mirror);
    }
  }

  /**
   * Mark the items and cells `examineBlocks` found to hold left-to-right text
   * only. Nothing else depends on it, so it comes after everything that is
   * read from the browser, which then has no reason to work out styles again
   * before the page is painted.
   */
  function holdPlain() {
    for (const [element, side] of held) setMark(element, MARK.plain, side);
    held = [];
  }

  function applyMirror(element, mirror) {
    for (const [property, value] of Object.entries(mirror)) element.style.setProperty(property, value);
    setMark(element, MARK.mirror, "");
  }

  function outermostCandidate(node, scope) {
    let found = null;
    for (let element = node; element; element = element.parentElement) {
      if (element.matches(candidates)) found = element;
      if (element === scope) break;
    }
    return found;
  }

  /** Every list and quotation is examined for mirroring again. */
  function forgetMirrors() {
    mirrorChecked = new WeakSet();
  }

  function forget() {
    forgetMirrors();
    freshBlocks = [];
    freshPlain = new Set();
    held = [];
  }

  return { processTree, examineBlocks, holdPlain, outermostCandidate, forgetMirrors, forget };
}
