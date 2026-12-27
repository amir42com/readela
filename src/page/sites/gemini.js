// Gemini page adapter: the only place that knows this site's structure.
//
// The site is built of elements of its own, named for what they are: a
// question of the reader's is a <user-query>, the text of a reply sits in a
// <message-content>. Reading is limited to those two. Text elsewhere on the
// page (start screen, settings, the side panel a document opens in) is left
// alone. The hooks were observed on the site on 2026-12-27.
//
// Access to this site is optional: the reader gives it (see
// `browser/access.js`), and without it nothing of Readela runs here.

import { NEVER_TOUCHED } from "./common.js";

const USER = "user-query";
const REPLY = "message-content";

export const gemini = Object.freeze({
  id: "gemini",
  name: "Gemini",

  hosts: Object.freeze(["gemini.google.com"]),
  optional: true,

  exclude: NEVER_TOUCHED,

  scope: "chat-window",

  // /app/<id>, also with a custom assistant, /gem/<name>/<id>, and for a
  // reader signed in to several accounts under /u/<number>/. The identifier
  // is hexadecimal; the site's other pages under /app/ have names.
  conversation: Object.freeze([/(?:^|\/)(?:app|gem\/[^/]+)\/([0-9a-f]{12,})(?:\/|$)/i]),

  // Only blocks inside a message are read.
  within: `${USER}, ${REPLY}`,

  // The reader's own message: one paragraph for each line.
  user: USER,

  // The text of a reply.
  prose: `${REPLY} .markdown`,

  // The root of a reply is as wide as the region that scrolls; every block in
  // it has this widest width and stands in the middle. A table may be wider.
  blockColumn: "708px",

  // A code block, with its header and controls.
  capsule: "code-block",

  // A turn (the reader's message and the reply to it) is identified by its id.
  turn: "id",
  turnElement: ".conversation-container",

  // The link of a conversation in the site's sidebar.
  rows: '[data-test-id="conversation"] a[href]',
});
