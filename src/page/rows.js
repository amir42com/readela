// Bookmarked conversations in the site's own lists.
//
// The one thing Readela does outside the conversation: the link of a
// conversation that has a saved place, in the sidebar or history the site
// shows, gets one attribute, and the stylesheet draws a small bookmark in
// the row from it. Only the link's address path is read, in memory. No
// title, label or address is kept, and nothing else about a row is changed.
//
// A row is recognised in one of two ways. Where its address names the
// conversation, the same key the place is stored under is derived from it.
// Where it does not (a site can list a conversation under an address other
// than the one it shows it at), the site's own mark on the row of the
// conversation shown says which row it is, and a fingerprint of that row's
// address path is kept with the place.

import { conversationId, conversationKey, rowFingerprint } from "../core/index.js";
import { MARK } from "./style.js";

// Addresses of rows whose conversation key is remembered, at most.
const ROW_MEMORY = 2000;

// A row is believed when it is still the one marked this long after it was
// first seen: about the time from one beat to the next.
const ROW_SEEN_MS = 500;

/**
 * @param {import("./page.js").Page} page
 * @param {object} reader what the rows need of the reader
 * @param {(request: object) => Promise<object>} reader.store
 * @param {(beats: number) => void} reader.wake looks at the page again on the next beats
 * @param {(stored: unknown) => void} reader.setMarks takes the stored places
 */
export function createRows(page, { store, wake, setMarks }) {
  const { document, site, state, isRendered, setMark, conversation } = page;

  const rowKeys = new Map(); // address of a row -> { key, row }: its conversation, its own fingerprint
  let rowsChanged = false; // a row of the site's lists came, went or changed
  let rowSeen = null; // { key, row, at }: the row the site marked as this conversation's, when first seen

  function rowOf(link) {
    const address = link.getAttribute("href") ?? "";
    const known = rowKeys.get(address);
    if (known !== undefined) return known;
    const found = { key: null, row: null };
    try {
      const url = new URL(address, document.location.href);
      if (site.hosts.includes(url.hostname)) {
        const id = conversationId(site.conversation, url.pathname);
        if (id !== null) found.key = conversationKey(site.id, id);
        else found.row = rowFingerprint(site.id, url.pathname);
      }
    } catch {
      // Not an address: no row of a conversation.
    }
    if (rowKeys.size >= ROW_MEMORY) rowKeys.clear();
    rowKeys.set(address, found);
    return found;
  }

  // The bookmark is drawn in the row a link sits in, which has to be the box
  // the link is positioned in; where it is not, the row is left unmarked.
  function sitsInRow(link) {
    const row = link.offsetParent;
    if (row === null || !row.contains(link)) return false;
    return row.getBoundingClientRect().height <= link.getBoundingClientRect().height * 3 + 24;
  }

  // The fingerprint of the row the site marks as the conversation shown,
  // where there is exactly one and its address does not name a conversation.
  function ownRow() {
    if (!site.rows || !site.rowShown) return null;
    let found = null;
    for (const link of document.querySelectorAll(site.rows)) {
      if (!link.matches(site.rowShown) || !isRendered(link)) continue;
      if (found !== null) return null;
      found = rowOf(link);
    }
    return found === null || found.key !== null ? null : found.row;
  }

  function markRows() {
    rowsChanged = false;
    if (!site.rows) return;
    const marked = document.querySelectorAll(`[${MARK.saved}]`);
    if (state.preferences === null || state.saved.size === 0) {
      for (const link of marked) link.removeAttribute(MARK.saved);
      return;
    }
    const wanted = new Set();
    for (const link of document.querySelectorAll(site.rows)) {
      const { key, row } = rowOf(link);
      if (!(key !== null ? state.saved.byKey.has(key) : row !== null && state.saved.rows.has(row))) continue;
      if (!link.hasAttribute(MARK.saved) && !sitsInRow(link)) continue;
      wanted.add(link);
      setMark(link, MARK.saved, site.rowPlacement ?? "");
    }
    for (const link of marked) if (!wanted.has(link)) link.removeAttribute(MARK.saved);
  }

  // Where a row is recognised by its fingerprint: keep the fingerprint of the
  // row the site marks as this conversation's with the place. It is written
  // when the same row has been seen for this conversation on two beats, and
  // the stored place names none or another. Only that one value changes.
  function learnRow() {
    if (state.preferences === null || !site.rowShown) return;
    const id = conversation();
    const key = id === null ? null : conversationKey(site.id, id);
    const record = key === null ? null : (state.saved.byKey.get(key) ?? null);
    const row = record === null ? null : ownRow();
    if (row === null || record.r === row) {
      rowSeen = null;
      return;
    }
    if (rowSeen === null || rowSeen.key !== key || rowSeen.row !== row) {
      rowSeen = { key, row, at: Date.now() };
      wake(2); // look once more
      return;
    }
    if (Date.now() - rowSeen.at < ROW_SEEN_MS) return;
    rowSeen = null;
    store({ change: "row", key, row }).then(
      (stored) => {
        if (state.preferences !== null) setMarks(stored);
      },
      () => {},
    );
  }

  function forget() {
    rowSeen = null;
    rowKeys.clear();
  }

  return {
    ownRow,
    markRows,
    learnRow,
    changed: () => rowsChanged,
    noteChange() {
      rowsChanged = true;
    },
    forget,
  };
}
