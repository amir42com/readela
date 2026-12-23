import assert from "node:assert/strict";
import { after, test } from "node:test";

// Firefox for Android offers no `commands` namespace. The background
// component must still load there and answer the page's requests to change
// the stored bookmarks, which are its other duty.
const listeners = [];
const opened = [];
const data = {};
let installed;
let windowless = false;
globalThis.browser = {
  runtime: {
    id: "readela@test",
    onMessage: { addListener: (listener) => listeners.push(listener) },
    onInstalled: { addListener: (listener) => (installed = listener) },
    getURL: (path) => `extension://readela/${path}`,
  },
  storage: {
    local: {
      async get(key) {
        return key in data ? { [key]: structuredClone(data[key]) } : {};
      },
      async set(values) {
        Object.assign(data, structuredClone(values));
      },
    },
  },
  tabs: {
    query: async () => [],
    sendMessage: async () => undefined,
    async create({ url }) {
      if (windowless) throw new Error("no window");
      opened.push(url);
    },
  },
};
await import("../../src/background/main.js");

after(() => {
  delete globalThis.browser;
  delete globalThis.readelaOnCommand;
});

test("the background component loads and writes bookmarks where the browser has no commands", async () => {
  assert.equal(listeners.length, 1, "the bookmark writer listens for the page");
  assert.equal(typeof globalThis.readelaOnCommand, "function");
  const answer = await globalThis.readelaOnCommand("bookmark", { id: 7 });
  assert.deepEqual(answer, { status: "unavailable" }, "a tab without Readela has no one to answer");
  const ignored = listeners[0]({ readelaStore: {} }, { id: "another-extension" }, () => {});
  assert.equal(ignored, false, "a message from elsewhere is not answered");
});

test("the page for a new reader opens once, at install, and never after an update", async () => {
  for (const reason of ["update", "browser_update", "chrome_update", "shared_module_update"]) await installed({ reason });
  assert.deepEqual(opened, []);
  await installed({ reason: "install" });
  assert.deepEqual(opened, ["extension://readela/welcome/welcome.html"]);
  // A browser with no window to open it in is not an error.
  windowless = true;
  await installed({ reason: "install" });
  assert.equal(opened.length, 1);
});
