// Return: looking through the conversation for a saved place that is not in the
// document, and bringing a place into view.

import { POSITION_STEPS } from "../core/index.js";

// Return, when the place is in a response that is not in the document: the
// conversation's scrolling region is searched in at most this many stops and
// this much time. One stop waits for the page to settle: at least the minimum,
// a little longer for a first change to the document where none has come yet,
// then until the document has been quiet for a moment, at most the maximum.
// At the beginning of what is loaded, the page is given GROW_MS to load what
// came before.
//
// The time is what a long conversation needs on a site that loads its earlier
// part a few turns at a time, each load a request of its own: thirty seconds
// reach back in the order of a hundred turns. Nothing is reported as found
// unless the place itself is then seen clearly in view within ARRIVE_MS.
const SEARCH_STOPS = 90;
const SEARCH_MS = 30000;
const SETTLE_MIN_MS = 120;
const SETTLE_WAIT_MS = 360;
const SETTLE_MAX_MS = 700;
const QUIET_MS = 100;
const GROW_MS = 2500;
const ROW_JUMPS = 10;
const ARRIVE_MS = 2500;
// A place is looked at this many times on arrival: seen in place, seen again
// once the page has settled, with room to be put back twice in between.
const ARRIVE_TRIES = 6;

// A stretch of a walk where nothing is in the document: this share of a screen.
const STRIDE = 0.8;
// Turns further apart than this are not one unbroken run.
const GAP = 32;
// Within this many pixels of an end of the scrolling region is at that end: a
// browser reports the region's size in whole pixels and its position in parts.
const EDGE = 2;

// The reader taking over stops a search, and from then on nothing is put back
// into view: these arrive only from real input.
const TAKEOVER = ["wheel", "touchstart", "pointerdown", "keydown"];

/**
 * @param {import("./page.js").Page} page
 * @param {ReturnType<typeof import("./places.js").createPlaces>} place
 */
export function createSearch(page, place) {
  const { document, site, view, root, turns, state } = page;
  const { isRendered, pause, scopeElement, conversation } = page;
  const { scrollerElement, scrolling, readingArea, responses, beginsIn, locate, flash } = place;

  let search = null; // { stop } while a place is being searched for or brought into view

  // Call `taken` when the reader takes over. Returns what stops listening.
  function onTakeover(taken) {
    for (const name of TAKEOVER) view.addEventListener(name, taken, { capture: true, passive: true });
    return () => {
      for (const name of TAKEOVER) view.removeEventListener(name, taken, { capture: true });
    };
  }

  // Wait for the page to settle after the conversation was scrolled.
  async function settle() {
    const began = Date.now();
    await pause(SETTLE_MIN_MS);
    // Nothing has changed yet: the page may still be bringing content in.
    while (state.changedAt < began && Date.now() - began < SETTLE_WAIT_MS) await pause(40);
    while (Date.now() - state.changedAt < QUIET_MS && Date.now() - began < SETTLE_MAX_MS) await pause(40);
  }

  // Look through the conversation for the response a place was saved in, when
  // that response is not in the document. A site can keep only the responses
  // near the viewport in the document, and can load the earlier part of a
  // conversation only when its beginning is scrolled into view.
  //
  // The conversation's own scrolling region is moved, and the page is asked
  // again after each move:
  //   1. where the site numbers its rows, a few jumps straight towards the
  //      row the place was saved in;
  //   2. then a walk in the direction the place is expected in, and after
  //      that in the other, each from where the reader was. A walk goes one
  //      stretch at a time. A stretch ends at the edge of what the site has
  //      in the document on that side, so nothing lies between two stops that
  //      was never in the document, and it is most of one screen where
  //      nothing is. At the beginning the page is given a moment to load what
  //      came before; if the conversation grows, the walk goes on.
  //
  // The search ends when the place is found, when the reader does anything,
  // when the conversation or Readela's state changes, and at its limits.
  // Unless it found the place or was taken over, it puts the conversation
  // back where it was.
  async function searchFor(record) {
    const scroller = scrollerElement();
    const page = scroller === (document.scrollingElement ?? root);
    const motion = scrolling(scroller);
    const frame = () => (page ? { top: 0, bottom: view.innerHeight } : scroller.getBoundingClientRect());
    const screen = () => (page ? view.innerHeight : scroller.clientHeight);

    const origin = { offset: motion.offset, fromEnd: motion.range() - motion.offset };
    const restore = () =>
      motion.moveTo(origin.fromEnd < origin.offset ? motion.range() - origin.fromEnd : origin.offset);
    const route = conversation();
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const live = () => !stopped && state.preferences !== null && conversation() === route;
    const release = onTakeover(stop);
    search = { stop };

    const began = Date.now();
    let stops = 0;
    const spent = () => stops >= SEARCH_STOPS || Date.now() - began > SEARCH_MS;
    let found = { status: "absent" };
    // One stop: move, let the page settle, ask again. True while the search goes on.
    const look = async (offset) => {
      stops += 1;
      motion.moveTo(offset);
      await settle();
      if (!live()) return false;
      found = locate();
      return found.status === "absent";
    };

    // The rows the site numbers, and the one nearest to the saved row.
    const nearestRow = () => {
      if (record.n === null) return null;
      const rows = responses().filter((response) => response.ordinal !== null);
      if (rows.length === 0) return null;
      const row = rows.reduce((best, other) =>
        Math.abs(other.ordinal - record.n) < Math.abs(best.ordinal - record.n) ? other : best,
      );
      return { row, rows, gap: record.n - row.ordinal };
    };

    // 1. By row number. The number only says which way to go and roughly how far.
    const jump = async () => {
      for (let jumps = 0; jumps < ROW_JUMPS && !spent(); jumps += 1) {
        const near = nearestRow();
        if (near === null || Math.abs(near.gap) <= 2) return true;
        const heights = near.rows.map((row) => row.holder.getBoundingClientRect().height);
        const average = heights.reduce((sum, height) => sum + height, 0) / heights.length;
        const from = near.row.holder.getBoundingClientRect().top - frame().top + motion.offset;
        if (!(await look(from + near.gap * average * 0.8 - screen() / 4))) return false;
      }
      return true;
    };

    // What the site has in the document around the viewport on one side: how
    // far the unbroken run of turns reaches beyond the edge of the viewport.
    const reach = (direction) => {
      const edges = frame();
      // Rows where the site numbers them, turns where it marks them, else the responses.
      const part = site.order ? `[${site.order}]` : turns;
      const boxes = (part ? [...scopeElement().querySelectorAll(part)] : responses().map((response) => response.holder))
        .filter(isRendered)
        .map((element) => element.getBoundingClientRect())
        .sort((first, second) => first.top - second.top);
      let run = null;
      for (const box of direction < 0 ? boxes.reverse() : boxes) {
        if (run === null) {
          if (box.bottom > edges.top && box.top < edges.bottom) run = box;
        } else if (direction < 0 ? run.top - box.bottom <= GAP && box.top < run.top : box.top - run.bottom <= GAP && box.bottom > run.bottom) {
          run = { top: Math.min(run.top, box.top), bottom: Math.max(run.bottom, box.bottom) };
        }
      }
      if (run === null) return 0;
      return Math.max(0, direction < 0 ? edges.top - run.top : run.bottom - edges.bottom);
    };

    // Whether the conversation grows at its beginning within a moment.
    const grows = async () => {
      const before = motion.range();
      const until = Date.now() + GROW_MS;
      while (live() && Date.now() < until) {
        await pause(80);
        if (motion.range() > before + 4) {
          await settle();
          return live();
        }
      }
      return false;
    };

    // 2. A walk towards the beginning (-1) or the end (+1). True while the search goes on.
    // The end of the region is where the position says so, within the
    // rounding of what a browser reports, and wherever a move no longer moves.
    const walk = async (direction) => {
      let held = false;
      for (;;) {
        if (spent()) return false;
        const at = motion.offset;
        const end = held || (direction < 0 ? at <= EDGE : at >= motion.range() - EDGE);
        if (end) {
          if (direction > 0 || !(await grows())) return live();
          held = false;
          found = locate();
          if (found.status !== "absent") return false;
          continue;
        }
        const stretch = Math.max(screen() * STRIDE, reach(direction) + screen() * 0.6);
        if (!(await look(at + direction * stretch))) return false;
        held = Math.abs(motion.offset - at) < 1;
      }
    };

    // Which way first: by row number where there is one, otherwise by where
    // the place was along the conversation when it was saved.
    const first = () => {
      const near = nearestRow();
      if (near !== null && near.gap !== 0) return Math.sign(near.gap);
      const here = (motion.offset + screen() / 2) / Math.max(1, scroller.scrollHeight);
      return record.p / POSITION_STEPS < here ? -1 : 1;
    };

    try {
      if (motion.range() > 0) {
        if (await jump()) {
          const direction = first();
          if (await walk(direction)) {
            restore();
            await settle();
            if (live()) await walk(-direction);
          }
        }
      }
      if (!live()) return { status: "stopped" };
      if (!found.element) {
        restore();
        found = found.status === "absent" || spent() ? { status: "absent" } : found;
      }
      return found;
    } finally {
      release();
      if (search?.stop === stop) search = null;
    }
  }

  // Bring a place into view and confirm it is there to be read: its beginning
  // a little below whatever covers the top of the reading area, with some of
  // what precedes it still in view. Returns what was found there, or null: a
  // place is reported as reached only when it is seen clearly. A reader who
  // scrolls, clicks or types meanwhile has taken over: the place is still
  // reported if it is there, but the conversation is not moved again.
  async function arrive(element, immediate) {
    const calm = immediate || view.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const motion = scrolling(scrollerElement());
    // What covers the edges of the scrolling region does not move while the
    // conversation does, so the reading area is worked out once.
    const area = readingArea();
    const put = (target, behavior) => {
      const box = target.getBoundingClientRect();
      const room = area.bottom - area.top;
      const lead = Math.min(room * 0.2, 120);
      // A block taller than the room below the lead begins at the top of the area.
      const want = area.top + (box.height > room - lead ? Math.min(lead, 4) : lead);
      if (Math.abs(box.top - want) >= 1) motion.moveBy(box.top - want, behavior);
    };
    const rest = async (target) => {
      const began = Date.now();
      let top = null;
      while (Date.now() - began < ARRIVE_MS) {
        await pause(90);
        if (state.preferences === null || !target.isConnected) return;
        const now = target.getBoundingClientRect().top;
        if (top !== null && Math.abs(now - top) < 1) return;
        top = now;
      }
    };

    let taken = false;
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const release = onTakeover(() => {
      taken = true;
    });
    search = { stop };

    try {
      put(element, calm ? "auto" : "smooth");
      await rest(element);
      // The page may have rendered the block again on the way, or moved it. And
      // seen in place once is not there to stay: a site that keeps only a part
      // of a long conversation in the document goes on laying it out after a
      // jump, and what was in view a moment ago is then somewhere else, with
      // another passage in its place. So the place is reported as reached only
      // when it is found in place a second time, after the page has settled;
      // one that moved is put back, and one that will not stay is not reported.
      let seen = false;
      for (let tries = 0; tries < ARRIVE_TRIES; tries += 1) {
        if (stopped) return { status: "stopped" };
        if (state.preferences === null) return null;
        const again = locate();
        if (!again.element) return null;
        if (beginsIn(area, again.element.getBoundingClientRect())) {
          if (seen) {
            flash(again.element);
            return again;
          }
          seen = true;
          await settle();
          continue;
        }
        if (taken) return { status: "stopped" };
        seen = false;
        put(again.element, "auto");
        await rest(again.element);
      }
      return null;
    } finally {
      release();
      if (search?.stop === stop) search = null;
    }
  }

  return { searchFor, arrive, stop: () => search?.stop() };
}
