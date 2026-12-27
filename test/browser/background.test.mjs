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
let access = true;
let givenAccess;
let takenAccess;
let fileAddress = (file) => `moz-extension://readela/${file}`;
const scripts = new Map();
globalThis.browser = {
  runtime: {
    id: "readela@test",
    onMessage: { addListener: (listener) => listeners.push(listener) },
    onInstalled: { addListener: (listener) => (installed = listener) },
    getURL: (path) => new URL(path, "moz-extension://readela/").href,
    // Firefox names the files of a content script by their whole address.
    getManifest: () => ({
      optional_host_permissions: ["https://gemini.google.com/*"],
      content_scripts: [{ js: [fileAddress("content.js")], css: [fileAddress("content.css")], run_at: "document_idle" }],
    }),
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
  permissions: {
    contains: async () => access,
    onAdded: { addListener: (listener) => (givenAccess = listener) },
    onRemoved: { addListener: (listener) => (takenAccess = listener) },
  },
  scripting: {
    getRegisteredContentScripts: async ({ ids }) => ids.filter((id) => scripts.has(id)).map((id) => scripts.get(id)),
    async registerContentScripts([script]) {
      if (scripts.has(script.id)) throw new Error("duplicate script id");
      scripts.set(script.id, script);
    },
    async updateContentScripts([script]) {
      if (!scripts.has(script.id)) throw new Error("no such script");
      scripts.set(script.id, script);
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
  assert.deepEqual(opened, ["moz-extension://readela/welcome/welcome.html"]);
  // A browser with no window to open it in is not an error.
  windowless = true;
  await installed({ reason: "install" });
  assert.equal(opened.length, 1);
});

test("the content script for the sites a reader allows is registered at an installation and after every update, once, by paths", async () => {
  const wanted = { id: "optional-sites", matches: ["https://gemini.google.com/*"], js: ["content.js"], css: ["content.css"], runAt: "document_idle" };
  for (const address of [(file) => `moz-extension://readela/${file}`, (file) => file]) {
    fileAddress = address;
    scripts.clear(); // the browser forgets it with an update
    await installed({ reason: "update" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([...scripts.values()], [wanted]);
    await installed({ reason: "chrome_update" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([...scripts.values()], [wanted]);
  }
});

test("access that is given registers the content script where that is missing", async () => {
  scripts.clear();
  await givenAccess();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual([...scripts.keys()], ["optional-sites"]);
});

test("access that is taken back, wherever, switches the site off and changes nothing else", async () => {
  const key = "readela.preferences";
  data[key] = { version: 2, enabled: true, theme: "paper", off: ["claude"] };
  await takenAccess(); // another access than the one that counts, or given again meanwhile
  assert.deepEqual(data[key].off, ["claude"]);
  access = false;
  await takenAccess();
  assert.deepEqual(data[key].off, ["claude", "gemini"]);
  assert.equal(data[key].theme, "paper");
  const before = structuredClone(data[key]);
  await takenAccess();
  assert.deepEqual(data[key], before);
  access = true;
});
