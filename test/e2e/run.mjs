// End-to-end checks in real browsers.
//
// The built extension is installed into a fresh temporary profile; no
// existing browser profile is read or changed. A synthetic conversation page
// is served at a https://chatgpt.com/ address by answering that one request
// inside the test browser, so the real manifest match pattern and the real
// content script are exercised. Every other request the page makes is
// refused and recorded.
//
//   node test/e2e/run.mjs [--browser chrome|firefox|edge] [--part a,b] [--jobs n] [--live] [--headed]
//
// The checks are divided into parts (see PARTS). Each part runs in a process
// and a browser of its own, several at the same time, and starts from a fresh
// profile, so no part depends on another. --part runs only the parts named;
// --jobs sets how many run at once (default 4, or the number of processors
// when that is lower). A browser named with --browser has to be there: when it
// is not, the run fails instead of passing with nothing checked. Microsoft
// Edge takes the Chrome package as it is, so it is run only when it is named.
//
// --live additionally opens the real start pages of the supported sites, signed
// out, without sending anything. It reports what it observed; it is a smoke
// check, not a substitute for the fixture checks.

import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

import { getInstalledBrowsers } from "@puppeteer/browsers";
import puppeteer from "puppeteer-core";

import { DEFAULT_PREFERENCES, PAGE_MARK, THEMES } from "../../src/core/index.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const results = path.join(root, "test-results");
const fixtureSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "conversation.html"), "utf8");
const claudeSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "claude-conversation.html"), "utf8");
const longSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "claude-long-conversation.html"), "utf8");
const FIXTURE_URL = "https://chatgpt.com/c/readela-fixture";
const CLAUDE_FIXTURE_URL = "https://claude.ai/chat/readela-fixture";
const geminiSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "gemini-conversation.html"), "utf8");
const GEMINI_FIXTURE_URL = "https://gemini.google.com/app/a1b2c3d4e5f60718";
const LONG_FIXTURE_URL = "https://claude.ai/chat/readela-long-fixture";
const chatgptLongSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "chatgpt-long-conversation.html"), "utf8");
const CHATGPT_LONG_URL = "https://chatgpt.com/c/readela-long-fixture";
const componentsSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "chatgpt-components.html"), "utf8");
const COMPONENTS_URL = "https://chatgpt.com/c/readela-components";
const draftsSource = readFileSync(path.join(root, "test", "e2e", "fixtures", "chatgpt-drafts.html"), "utf8");
const DRAFTS_URL = "https://chatgpt.com/c/readela-drafts";
// The single-page sites change the address without loading a document; a
// reload at such an address is answered with the conversation it belongs to.
const FIXTURES = {
  [FIXTURE_URL]: fixtureSource,
  "https://chatgpt.com/g/g-p-0123456789abcdef-fixture-project/c/readela-fixture": fixtureSource,
  [CLAUDE_FIXTURE_URL]: claudeSource,
  [GEMINI_FIXTURE_URL]: geminiSource,
  [LONG_FIXTURE_URL]: longSource,
  [CHATGPT_LONG_URL]: chatgptLongSource,
  [COMPONENTS_URL]: componentsSource,
  [DRAFTS_URL]: draftsSource,
};

// A file inside the installed extension: never a network request.
const EXTENSION_FILE = /^(?:chrome|moz)-extension:\/\//;

const FIREFOX_ADDON_ID = "readela@amir42.com";
const FIREFOX_UUID = "5f0d3b0e-6a57-4a3e-9d1f-7c1c2f4a9b10"; // fixed so the popup address is known

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const selected = option("--browser") ? [option("--browser")] : ["chrome", "firefox"];
// The package a browser is given: Edge has none of its own.
const packageOf = (name) => (name === "edge" ? "chrome" : name);

// The parts, the longest first so that none is left to run alone at the end:
// the fixtures each has to have opened, and whether it stores bookmarks.
const PARTS = {
  bookmark: { opens: [], bookmarks: true },
  "long-search": { opens: [CHATGPT_LONG_URL], bookmarks: true },
  "long-reopened": { opens: [CHATGPT_LONG_URL], bookmarks: true },
  idle: { opens: [], bookmarks: false, browsers: ["chrome", "edge"] },
  claude: { opens: [LONG_FIXTURE_URL], bookmarks: true },
  gemini: { opens: [GEMINI_FIXTURE_URL], bookmarks: true },
  reading: { opens: [], bookmarks: false },
  components: { opens: [], bookmarks: true },
  popup: { opens: [], bookmarks: false },
  // These start browsers of their own and are not steps of the suite.
  restart: { alone: true },
  install: { alone: true },
  dark: { alone: true, browsers: ["firefox"] },
};
const headless = !flag("--headed");
// Firefox before version 147 has no Navigation API, and Readela then compares
// the address on a beat. With this flag Firefox is started without that API,
// so the path those versions take is the one that is run.
const withoutNavigation = flag("--without-navigation");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Browser start-up

function chromeExecutable() {
  const candidates = [
    process.env.READELA_CHROME,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

function edgeExecutable() {
  const candidates = [
    process.env.READELA_EDGE,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/microsoft-edge",
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

async function firefoxExecutable() {
  if (process.env.READELA_FIREFOX) return process.env.READELA_FIREFOX;
  const cacheDir = path.join(root, ".cache", "browsers");
  if (!existsSync(cacheDir)) return undefined;
  const installed = await getInstalledBrowsers({ cacheDir });
  return installed.find((entry) => entry.browser === "firefox")?.executablePath;
}

// A screen of an ordinary size: a popup is given no more than the screen has.
const CHROME_ARGS = ["--window-size=1280,1000", ...(headless ? ["--screen-info={1600x1200}"] : [])];

// Firefox has no runtime colour-scheme emulation through this protocol; the
// scheme is fixed for a launch by preference (0 dark, 1 light).
async function start(name, firefoxScheme = "light", userDataDir = undefined, before = async (_browser) => {}) {
  const extensionPath = path.join(root, "dist", packageOf(name));
  if (!existsSync(path.join(extensionPath, "manifest.json"))) {
    throw new Error(`dist/${packageOf(name)} is missing; run "npm run build" first`);
  }

  if (name !== "firefox") {
    const executablePath = name === "edge" ? edgeExecutable() : chromeExecutable();
    if (!executablePath) return { unavailable: name === "edge" ? "no Microsoft Edge executable found (set READELA_EDGE)" : "no Chrome or Chromium executable found (set READELA_CHROME)" };
    const browser = await puppeteer.launch({ browser: "chrome", executablePath, headless, pipe: true, enableExtensions: true, userDataDir, args: CHROME_ARGS });
    await before(browser);
    const id = await browser.installExtension(extensionPath);
    return { browser, popupUrl: `chrome-extension://${id}/popup/popup.html`, input: true, welcome: await firstPage(browser) };
  }

  const executablePath = await firefoxExecutable();
  if (!executablePath) return { unavailable: 'no Firefox executable found (run "npm run browsers:firefox" or set READELA_FIREFOX)' };
  const browser = await puppeteer.launch({
    browser: "firefox",
    executablePath,
    headless,
    userDataDir,
    // Lets the automation protocol open the extension's own popup page: the
    // argument up to Firefox 158, the variable from 159, which removed the
    // argument (https://bugzilla.mozilla.org/show_bug.cgi?id=2054896).
    args: ["--remote-allow-system-access"],
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
    extraPrefsFirefox: {
      "extensions.webextensions.uuids": JSON.stringify({ [FIREFOX_ADDON_ID]: FIREFOX_UUID }),
      "layout.css.prefers-color-scheme.content-override": firefoxScheme === "dark" ? 0 : 1,
      ...(withoutNavigation ? { "dom.navigation.webidl.enabled": false } : {}),
    },
  });
  await before(browser);
  await browser.installExtension(extensionPath);
  // Firefox's automation protocol does not deliver pointer or key input to an
  // extension page, so there the real popup is operated through its DOM.
  return { browser, popupUrl: `moz-extension://${FIREFOX_UUID}/popup/popup.html`, input: false, welcome: await firstPage(browser) };
}

// The page Readela opens once, when it is installed. The checks wait for it,
// so that it does not come to the front of a page they are working on, and
// close it.
async function firstPage(browser) {
  for (let waited = 0; waited < 8000; waited += 100) {
    for (const page of await browser.pages()) {
      // Firefox's automation protocol does not report the address of a tab
      // that has moved into the extension's process, so the page is asked.
      const address = await page.evaluate(() => location.href).catch(() => "");
      if (!address.endsWith("/welcome/welcome.html")) continue;
      // It is given back once it has read the settings. Firefox 162 keeps the
      // storage listener of an extension page that is closed while its first
      // one is still being added, and that listener then stops every later
      // page of the extension from hearing a change.
      await page.waitForFunction(() => document.querySelector('[data-look][aria-pressed="true"]') !== null, { timeout: 15000, polling: 50 });
      return page;
    }
    await sleep(100);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Page helpers

// The ChatGPT fixture's column in the middle of a conversation wider than it.
const ROOMY = "main { max-width: none !important; } .thread { box-sizing: border-box; max-width: 760px; margin-inline: auto; }";

async function openFixture(browser, requests, address = FIXTURE_URL) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 900 });
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = request.url();
    requests.push(url);
    if (url in FIXTURES) {
      request.respond({ status: 200, contentType: "text/html; charset=utf-8", body: FIXTURES[url] });
    } else if (EXTENSION_FILE.test(url)) {
      request.continue();
    } else {
      request.abort();
    }
  });
  await page.goto(address, { waitUntil: "load" });
  return page;
}

// The popup is set in the packaged fonts, on every machine the same.
const settlePopupFont = (popup) => popup.evaluate(() => document.fonts.ready.then(() => null));

// A part of the popup that is shown when it is of use.
const waitUntilShown = (popup, selector, timeout = 15000) =>
  popup.waitForFunction((s) => document.querySelector(s).getClientRects().length > 0, { timeout, polling: 200 }, selector);

// Firefox moves the tab into its extension process during this navigation and
// the automation protocol does not report the load, so readiness is checked
// on the page itself. The settings are opened, as a reader who wants to change
// one does, unless the popup is to be judged as it opens.
async function loadPopup(popup, popupUrl, { adjust = true } = {}) {
  await popup.goto(popupUrl, { waitUntil: "domcontentloaded", timeout: 5000 }).catch(() => {});
  await popup.waitForFunction(() => document.querySelector('input[name="direction"]:checked') !== null, {
    timeout: 15000,
  });
  if (adjust) await popup.$eval("#adjust", (element) => element.click());
  await settlePopupFont(popup);
}

// Firefox does not activate a tab that shows an extension page through the
// automation protocol; the checks do not depend on which tab is in front.
const front = (target) => target.bringToFront().catch(() => {});

// The built popup document served as an ordinary page with an in-memory
// stand-in for extension storage. Used only where real input cannot reach the
// extension page: it shows how this browser's engine renders and operates the
// popup, not that the installed popup was operated.
async function openStandInPopup(browser, name) {
  const directory = path.join(root, "dist", packageOf(name));
  const standIn =
    `globalThis.browser = (() => { const data = { "readela.preferences": ${JSON.stringify(DEFAULT_PREFERENCES)} }; return { ` +
    "runtime: { id: 'stand-in', getManifest: () => ({ version: '0.0.0' }) }, " +
    "tabs: { query: async () => [{ id: 1 }], sendMessage: async () => ({ status: 'none', page: 'ready' }) }, " +
    "storage: { local: { get: async () => ({ ...data }), set: async (values) => { Object.assign(data, values); } }, " +
    "onChanged: { addListener() {}, removeListener() {} } } }; })();";
  const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2" };
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = new URL(request.url());
    const file = path.join(directory, path.normalize(url.pathname));
    if (url.host !== "popup.readela.test" || !existsSync(file)) return request.abort();
    let body = readFileSync(file);
    if (file.endsWith(".html")) body = String(body).replace('<script src="popup.js">', `<script>${standIn}</script><script src="popup.js">`);
    return request.respond({ status: 200, contentType: types[path.extname(file)], body });
  });
  await page.goto("https://popup.readela.test/popup/popup.html", { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector('input[name="direction"]:checked') !== null);
  await page.$eval("#adjust", (element) => element.click());
  await settlePopupFont(page);
  return page;
}

async function openPopup(browser, popupUrl) {
  const popup = await browser.newPage();
  await popup.setViewport({ width: 360, height: 640 });
  await loadPopup(popup, popupUrl, { adjust: false });
  // A reader who has chosen before. What a new one sees has a check of its own.
  await popup.evaluate(async (defaults) => {
    const { local } = (globalThis.browser ?? globalThis.chrome).storage;
    if ((await local.get("readela.preferences"))["readela.preferences"] === undefined) await local.set({ "readela.preferences": defaults });
  }, DEFAULT_PREFERENCES);
  await loadPopup(popup, popupUrl);
  return popup;
}

const waitForMark = (page, selector, value, timeout = 5000) =>
  page.waitForFunction(
    (s, v) => document.querySelector(s)?.getAttribute("data-readela-dir") === v,
    { timeout },
    selector,
    value,
  );

// Facts about elements, read inside the page.
const inspect = (page, selectors) =>
  page.evaluate((list) => {
    const facts = {};
    for (const selector of list) {
      const element = document.querySelector(selector);
      const style = getComputedStyle(element);
      facts[selector] = {
        mark: element.getAttribute("data-readela-dir"),
        top: element.hasAttribute("data-readela-top"),
        marks: element.getAttributeNames().filter((name) => name.startsWith("data-readela")),
        direction: style.direction,
        unicodeBidi: style.unicodeBidi,
        textAlign: style.textAlign,
        paddingLeft: style.paddingLeft,
        paddingRight: style.paddingRight,
        borderLeftWidth: style.borderLeftWidth,
        borderRightWidth: style.borderRightWidth,
        fontFamily: style.fontFamily,
        lineHeight: style.lineHeight,
        zoom: style.zoom,
        fontSize: style.fontSize,
        text: element.textContent,
      };
    }
    return facts;
  }, selectors);

// Horizontal position of one character as laid out, to check visual order.
const characterLeft = (page, selector, character, fromEnd = false) =>
  page.evaluate(
    (s, c, last) => {
      const element = document.querySelector(s);
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const hits = [];
      while (walker.nextNode()) {
        const data = walker.currentNode.data;
        for (let index = data.indexOf(c); index !== -1; index = data.indexOf(c, index + 1)) {
          hits.push([walker.currentNode, index]);
        }
      }
      const [node, index] = last ? hits.at(-1) : hits[0];
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      return range.getBoundingClientRect().left;
    },
    selector,
    character,
    fromEnd,
  );

const footprint = (page) =>
  page.evaluate(() => {
    const marked = [...document.querySelectorAll("*")].filter((element) =>
      element.getAttributeNames().some((name) => name.startsWith("data-readela")),
    );
    const customProperties = [...document.querySelectorAll("[style]")].filter((element) =>
      element.getAttribute("style").includes("--readela"),
    );
    return { marked: marked.length, customProperties: customProperties.length };
  });

function relativeLuminance([red, green, blue]) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

function contrast(foreground, background) {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const rgb = (value) => value.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
const hexRgb = (hex) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
const isColour = (computed, hex) => rgb(computed).join() === hexRgb(hex).join();

// Colours of elements as rendered: the text colour, the element's own
// background and the first background behind it that covers what is under it
// (a faint see-through tint is not what text is read against), with its
// shape. How opaque a colour is, is asked of the browser itself, by painting it.
const colours = (page, selectors) =>
  page.evaluate((list) => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const painted = (colour) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "#000";
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data[3];
    };
    const facts = {};
    for (const selector of list) {
      const element = document.querySelector(selector);
      const style = getComputedStyle(element);
      let background = style.backgroundColor;
      for (let node = element.parentElement; node && painted(background) < 200; node = node.parentElement) {
        background = getComputedStyle(node).backgroundColor;
      }
      const box = element.getBoundingClientRect();
      facts[selector] = {
        color: style.color,
        own: style.backgroundColor,
        opacity: painted(style.backgroundColor),
        background: painted(background) < 200 ? "rgb(255, 255, 255)" : background,
        sheet: element.getAttribute("data-readela-sheet"),
        island: element.getAttribute("data-readela-island"),
        underline: style.textDecorationLine,
        shadow: style.boxShadow,
        font: style.fontFamily,
        radius: style.borderTopLeftRadius,
        overflow: `${style.overflowX} ${style.overflowY}`,
        edges: [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor].join(" | "),
        box: [box.left, box.top, box.right, box.bottom].map(Math.round).join(" "),
      };
    }
    return facts;
  }, selectors);

// The first pixel of a PNG image. In the first row every PNG filter leaves
// the first pixel as it is.
function firstPixel(png) {
  const chunks = [];
  let depth = 0;
  let colourType = 0;
  for (let offset = 8; offset < png.length; ) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("latin1", offset + 4, offset + 8);
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") [depth, colourType] = [body[8], body[9]];
    if (type === "IDAT") chunks.push(body);
    offset += 12 + length;
  }
  assert.ok(depth === 8 && (colourType === 2 || colourType === 6), `PNG format ${depth}/${colourType}`);
  const raw = inflateSync(Buffer.concat(chunks));
  return [raw[1], raw[2], raw[3]];
}

// One pixel of the page as the browser painted it.
const pixelAt = async (page, x, y) =>
  firstPixel(Buffer.from(await page.screenshot({ clip: { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 } })));
const near = (pixel, expected, tolerance = 4) => pixel.every((value, index) => Math.abs(value - expected[index]) <= tolerance);

// Paper and Night on one synthetic conversation. Readela owns the text of a
// response and nothing else: the reading surface and its text take the
// theme's colours at 10:1 or better; a code block stays the site's as a whole,
// with nothing of another colour showing around its corners; the reader's own
// messages, the application shell, a layout that is not recognised and a
// conversation the site keeps hidden do not change at all. Run with the page
// in a light and in a dark colour scheme, so each theme is checked both with
// and against the site's own.
async function checkReadingThemes({ name, page, choose, scheme, parts, report }) {
  const units = parts.units ?? [];
  const semantic = parts.semantic ? Object.values(parts.semantic) : [];
  const all = [
    ...new Set([
      ...parts.text, parts.link, parts.inlineCode, ...(parts.tokens ?? []), parts.header, parts.sheet, parts.site, ...parts.outside, ...semantic,
      ...units.flatMap((unit) => [unit.frame, unit.unit, ...unit.inside]),
      ...(parts.pre ? [parts.pre] : []),
    ]),
  ];
  const original = await colours(page, all);
  // The site's own colours: the background painted behind the conversation
  // and the text colour there.
  const site = { surface: original[parts.site].own, text: original[parts.site].color };
  assert.equal(original[parts.site].opacity, 255, `the ${scheme} page has a painted background: ${site.surface}`);
  const kept = parts.kept ? await page.$eval(parts.kept, (element) => element.outerHTML) : null;

  for (const [theme, palette] of Object.entries(THEMES)) {
    await choose("theme", theme);
    await page.waitForFunction(
      (selector, value) =>
        document.documentElement.getAttribute("data-readela-theme") === value &&
        document.querySelector(selector).hasAttribute("data-readela-sheet"),
      {},
      parts.sheet,
      theme,
    );
    const facts = await colours(page, all);
    const label = `${theme} on a ${scheme} ${parts.name} page`;

    assert.equal(facts[parts.sheet].sheet, "", `${label}: the response text is the reading surface`);
    assert.ok(isColour(facts[parts.sheet].own, palette.surface), `${label}: surface ${facts[parts.sheet].own}`);
    const ratios = {};
    for (const selector of parts.text) {
      assert.ok(isColour(facts[selector].color, palette.text), `${label}: ${selector} text ${facts[selector].color}`);
      const ratio = contrast(rgb(facts[selector].color), rgb(facts[selector].background));
      ratios[selector] = Math.round(ratio * 100) / 100;
      assert.ok(ratio >= 10, `${label}: ${selector} contrast ${ratio.toFixed(2)}`);
    }
    assert.ok(isColour(facts[parts.link].color, palette.link), `${label}: link colour ${facts[parts.link].color}`);
    assert.match(facts[parts.link].underline, /underline/, `${label}: links are underlined, not colour alone`);
    assert.ok(contrast(rgb(facts[parts.link].color), rgb(facts[parts.link].background)) >= 7, `${label}: link contrast`);
    // Inline code, a function name, a version, a key, sample output: each
    // stands out from the sentence at a glance, by a colour, a ground and a
    // line of its own, and keeps its monospaced font.
    for (const selector of [parts.inlineCode, ...(parts.tokens ?? [])]) {
      const token = facts[selector];
      assert.ok(isColour(token.color, palette.codeText), `${label}: ${selector} text ${token.color}`);
      assert.ok(isColour(token.own, palette.code), `${label}: ${selector} ground ${token.own}`);
      assert.ok(token.shadow.includes("inset") && isColour(token.shadow, palette.codeLine), `${label}: ${selector} line ${token.shadow}`);
      assert.ok(contrast(rgb(token.color), rgb(token.own)) >= 6, `${label}: ${selector} contrast`);
      const apart = rgb(token.color).reduce((sum, value, index) => sum + Math.abs(value - hexRgb(palette.text)[index]), 0);
      assert.ok(apart >= 90, `${label}: ${selector} is not the colour of the sentence (${apart})`);
      assert.notEqual(token.own, facts[parts.text[0]].own, `${label}: ${selector} has a ground the sentence has not`);
      assert.equal(token.font, original[selector].font, `${label}: ${selector} font`);
      assert.match(token.font, /monospace/, `${label}: ${selector} is monospaced`);
    }
    assert.ok(isColour(facts[parts.header].own, palette.head), `${label}: table header background`);

    if (parts.pre) {
      // A plain pre block with a see-through background: on the site's own
      // background, with the site's own text colour.
      assert.equal(facts[parts.pre].own, site.surface, `${label}: code block background`);
      assert.equal(facts[parts.pre].color, site.text, `${label}: code block text`);
      assert.equal(facts[parts.pre].island, "surface text", `${label}: code block is a unit of the site's`);
    }

    // A code block with a header and controls is one unit of the site's:
    // every colour in it, its own background, its shape and its clipping are
    // as the site made them.
    for (const unit of units) {
      for (const selector of [unit.unit, ...unit.inside]) {
        assert.deepEqual(
          { color: facts[selector].color, own: facts[selector].own, radius: facts[selector].radius, overflow: facts[selector].overflow, edges: facts[selector].edges },
          { color: original[selector].color, own: original[selector].own, radius: original[selector].radius, overflow: original[selector].overflow, edges: original[selector].edges },
          `${label}: ${selector} is as the site made it`,
        );
      }
      assert.equal(facts[unit.frame].box, facts[unit.unit].box, `${label}: ${unit.frame} is exactly as large as the unit in it`);
      assert.equal(facts[unit.frame].overflow, original[unit.frame].overflow, `${label}: ${unit.frame} clips nothing it did not clip`);
      if (original[unit.unit].opacity === 255) {
        // The unit brings an opaque background: nothing is painted behind it.
        assert.ok(!facts[unit.frame].island.includes("surface"), `${label}: ${unit.frame} needs no background (${facts[unit.frame].island})`);
        if (unit.frame !== unit.unit) assert.equal(facts[unit.frame].opacity, 0, `${label}: nothing is painted behind ${unit.unit}`);
      } else {
        // The unit is see-through: the site's own background is behind it, in
        // the unit's own rounded shape.
        assert.ok(facts[unit.frame].island.includes("surface round"), `${label}: ${unit.frame} (${facts[unit.frame].island})`);
        assert.equal(facts[unit.frame].own, site.surface, `${label}: the site's background behind ${unit.unit}`);
        assert.equal(facts[unit.frame].radius, original[unit.unit].radius, `${label}: in the unit's own shape`);
        assert.notEqual(parseFloat(facts[unit.frame].radius), 0, `${label}: the unit is rounded`);
      }
      // What the browser painted just inside the corner of the unit's box,
      // outside its rounded shape: the reading surface, not a white or black
      // corner of a wrapper.
      const corner = await page.evaluate((selector) => {
        const element = document.querySelector(selector);
        element.scrollIntoView({ block: "center" });
        const box = element.getBoundingClientRect();
        return { x: box.left + 2, y: box.top + 2, inside: [box.left + box.width / 2, box.top + 4] };
      }, unit.frame);
      const painted = await pixelAt(page, corner.x, corner.y);
      assert.ok(near(painted, hexRgb(palette.surface)), `${label}: corner of ${unit.frame} is painted ${painted}, the surface is ${hexRgb(palette.surface)}`);
      assert.ok(contrast(rgb(facts[unit.inside[0]].color), rgb(facts[unit.inside[0]].background)) >= 4.5, `${label}: ${unit.inside[0]} stays readable`);
    }

    if (parts.semantic) {
      const names = parts.semantic;
      const extra = await page.evaluate((selectors) => {
        const style = (selector, pseudo) => getComputedStyle(document.querySelector(selector), pseudo);
        const quote = style(selectors.quote);
        const sides = ["Left", "Right"].filter((side) => parseFloat(quote[`border${side}Width`]) > 0);
        const table = document.querySelector(selectors.tableScroll);
        const frame = document.querySelector(selectors.tableFrame);
        const frameBox = frame.getBoundingClientRect();
        const sheetBox = frame.closest('[data-readela-sheet=""]').getBoundingClientRect();
        const frameStyle = getComputedStyle(frame);
        table.scrollLeft = 60;
        const scrolled = table.scrollLeft;
        table.scrollLeft = 0;
        return {
          tableWider: frameBox.left <= sheetBox.left - 30 && frameBox.right >= sheetBox.right + 30,
          tableShadow: frameStyle.boxShadow,
          tableRadius: frameStyle.borderTopLeftRadius,
          tableFrameOverflow: `${frameStyle.overflowX} ${frameStyle.overflowY}`,
          tableScrolls: table.scrollWidth > table.clientWidth + 20 && scrolled === 60,
          tableHeads: document.querySelectorAll(`${selectors.tableFrame} th`).length,
          marker: style(selectors.item, "::marker").color,
          quoteSides: sides.length,
          quoteBar: quote[`border${sides[0]}Color`],
          quoteWidth: parseFloat(quote[`border${sides[0]}Width`]),
          quoteIndent: parseFloat(quote.paddingLeft) + parseFloat(quote.paddingRight),
          cellEdge: style(selectors.cell).borderTopColor,
          formulaLine: style(selectors.formulaLine).borderBottomColor,
          formulaText: style(selectors.formula).color,
          formulaFont: style(selectors.formula).fontFamily,
          tableOverflow: getComputedStyle(table).overflowX,
          tableSheet: table.getAttribute("data-readela-sheet"),
          tableFrameSheet: document.querySelector(selectors.tableFrame).getAttribute("data-readela-sheet"),
          tableFrameIsland: document.querySelector(selectors.tableFrame).getAttribute("data-readela-island"),
        };
      }, names);
      const surface = hexRgb(palette.surface);
      // A list marker, small and struck text: secondary text, still at 7:1.
      for (const [what, colour] of [["list marker", extra.marker], ["struck text", facts[names.struck].color], ["small text", facts[names.small].color]]) {
        assert.ok(isColour(colour, palette.muted), `${label}: ${what} ${colour}`);
        assert.ok(contrast(rgb(colour), surface) >= 7, `${label}: ${what} contrast`);
      }
      // A quotation keeps its indentation and a bar that can be seen.
      assert.equal(extra.quoteSides, 1, `${label}: the quotation has one bar`);
      assert.ok(isColour(extra.quoteBar, palette.quote), `${label}: quotation bar ${extra.quoteBar}`);
      assert.ok(extra.quoteWidth >= 2 && extra.quoteIndent >= 8, `${label}: quotation bar ${extra.quoteWidth}px, indent ${extra.quoteIndent}px`);
      assert.ok(contrast(rgb(extra.quoteBar), surface) >= 3, `${label}: quotation bar contrast`);
      // Highlighted text stays highlighted.
      assert.ok(isColour(facts[names.highlight].own, palette.selection), `${label}: highlight ${facts[names.highlight].own}`);
      assert.ok(contrast(rgb(facts[names.highlight].color), rgb(facts[names.highlight].own)) >= 7, `${label}: highlighted text contrast`);
      // A table keeps its lines, and its wrappers are part of the surface and
      // still scroll sideways.
      assert.ok(isColour(extra.cellEdge, palette.rule), `${label}: table line ${extra.cellEdge}`);
      assert.deepEqual(
        { overflow: extra.tableOverflow, scroll: extra.tableSheet, frame: extra.tableFrameSheet, unit: extra.tableFrameIsland },
        { overflow: "auto", scroll: "inner", frame: "inner", unit: null },
        `${label}: table wrappers`,
      );
      // A table wider than the text stays as wide and still scrolls sideways.
      // It carries the reading surface with it: one ground, the surface's own
      // margin to its sides, rounded corners, and nothing clipped.
      assert.equal(extra.tableWider, true, `${label}: the table is wider than the text`);
      assert.equal(extra.tableScrolls, true, `${label}: the table scrolls sideways`);
      assert.equal(extra.tableHeads, 4, `${label}: the table has its headers`);
      assert.ok(isColour(facts[names.tableFrame].own, palette.surface), `${label}: table ground ${facts[names.tableFrame].own}`);
      assert.equal(facts[names.tableScroll].opacity, 0, `${label}: only the outermost wrapper paints`);
      assert.equal(extra.tableShadow.match(/rgb/g)?.length, 2, `${label}: a margin on each side (${extra.tableShadow})`);
      assert.ok(isColour(extra.tableShadow, palette.surface), `${label}: the margin is the surface's`);
      assert.equal(extra.tableRadius, "4px", `${label}: rounded like the surface`);
      assert.equal(extra.tableFrameOverflow, "visible visible", `${label}: nothing is clipped`);
      {
        // What the browser painted beside the table: the surface up to its
        // margin on both sides, and the site's own page beyond it. No strip
        // of another colour, and none left hanging out.
        // A scrollbar that fades in and out over the page is no part of what
        // the page painted there, so it is left out while this is looked at.
        // The conversation is given room beside its column, so that what lies
        // beyond the margin is its own ground.
        const unbarred = await page.addStyleTag({ content: `* { scrollbar-width: none !important; } ${ROOMY}` });
        const beside = await page.evaluate((selector) => {
          const frame = document.querySelector(selector);
          frame.scrollIntoView({ block: "center" });
          const box = frame.getBoundingClientRect();
          return { left: box.left, right: box.right, y: box.top + box.height / 2 };
        }, names.tableFrame);
        for (const x of [beside.left - 5, beside.left - 24, beside.right + 4, beside.right + 23]) {
          const painted = await pixelAt(page, x, beside.y);
          assert.ok(near(painted, surface), `${label}: beside the table at ${Math.round(x)} is painted ${painted}, the surface is ${surface}`);
        }
        for (const x of [beside.left - 32, beside.right + 31]) {
          const painted = await pixelAt(page, x, beside.y);
          assert.ok(near(painted, rgb(site.surface)), `${label}: beyond the table's margin at ${Math.round(x)} is painted ${painted}, the page is ${rgb(site.surface)}`);
        }
        await unbarred.evaluate((element) => element.remove());
      }
      // A row of controls inside a response shows nothing but icons, as the
      // site's does: it is the site's, and nothing is painted behind it.
      assert.equal(facts[names.controls].opacity, 0, `${label}: nothing is painted behind the table's controls`);
      assert.ok(facts[names.controls].island !== null && !facts[names.controls].island.includes("surface"), `${label}: table controls (${facts[names.controls].island})`);
      // A formula keeps its own font, and the lines it is drawn with keep the text's colour.
      assert.equal(extra.formulaLine, extra.formulaText, `${label}: formula line`);
      assert.ok(isColour(extra.formulaText, palette.text), `${label}: formula text`);
      assert.match(extra.formulaFont, /Times New Roman/, `${label}: formula font`);
    }

    for (const selector of parts.outside) {
      assert.deepEqual(
        { color: facts[selector].color, own: facts[selector].own, sheet: facts[selector].sheet, island: facts[selector].island },
        { color: original[selector].color, own: original[selector].own, sheet: null, island: null },
        `${label}: ${selector} is not Readela's and is unchanged`,
      );
    }
    if (parts.kept) {
      assert.equal(await page.$eval(parts.kept, (element) => element.outerHTML), kept, `${label}: the hidden conversation is untouched`);
    }
    const selection = await page.evaluate((selector) => {
      const style = getComputedStyle(document.querySelector(selector), "::selection");
      return { background: style.backgroundColor, color: style.color };
    }, parts.text[0]);
    assert.ok(isColour(selection.background, palette.selection), `${label}: selection background ${selection.background}`);
    assert.ok(contrast(rgb(selection.color), rgb(selection.background)) >= 7, `${label}: selected text contrast`);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      true,
      `${label}: no horizontal scrolling introduced`,
    );
    ((report.readingThemeContrast ??= {})[parts.name] ??= {})[label] = ratios;
    await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "start" }), parts.sheet);
    await page.screenshot({ path: path.join(results, `${name}-${parts.name}-${theme}-on-${scheme}.png`) });
    if (units.length > 0) {
      await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "center" }), units[0].frame);
      await page.screenshot({ path: path.join(results, `${name}-${parts.name}-${theme}-on-${scheme}-code.png`) });
    }
  }

  await choose("theme", "page");
  await page.waitForFunction(() => document.querySelector("[data-readela-sheet], [data-readela-island]") === null);
  const restored = await colours(page, all);
  for (const selector of all) {
    assert.deepEqual(
      { color: restored[selector].color, own: restored[selector].own, radius: restored[selector].radius },
      { color: original[selector].color, own: original[selector].own, radius: original[selector].radius },
      `Original restores ${selector}`,
    );
  }
  assert.equal(
    await page.evaluate(() => document.documentElement.getAttribute("style")),
    null,
    "nothing is left on the root element",
  );
  assert.equal(
    await page.evaluate(() => document.querySelectorAll('[style*="--readela-island"]').length),
    0,
    "nothing is left on a code block",
  );
}

const CHATGPT_PARTS = {
  name: "chatgpt",
  sheet: "#md-fa",
  // The conversation region paints the page background: opaque black in the dark theme.
  site: "#main",
  text: ["#p-en-start", "#h-fa", "#li-fa-1", "#quote-fa-p", "#td-fa", "#th-fa", "#math", "#p-en", "#li-en-a", "#p-tokens"],
  link: "#link-text",
  inlineCode: "#inline-code",
  // A function name, a branch, a version, a key, sample output, and code in a table cell.
  tokens: ["#token-fn", "#token-branch", "#token-version", "#token-kbd", "#token-samp", "#td-code"],
  pre: "#code-block",
  header: "#th-fa",
  units: [
    // A rounded code block without a pre element, inside a plain wrapper.
    { frame: "#block-wrap", unit: "#block", inside: ["#block-label", "#block-code", "#block-keyword", "#block-copy"] },
    // The same inside a list item, where it is surrounded by reading text.
    { frame: "#nested-block", unit: "#nested-block", inside: ["#nested-label", "#nested-code", "#nested-copy"] },
  ],
  semantic: {
    item: "#li-fa-1",
    quote: "#quote-fa",
    struck: "#struck-text",
    small: "#small-text",
    highlight: "#marked-text",
    cell: "#td-fa",
    formula: "#math",
    formulaLine: "#math-line",
    tableScroll: "#table-scroll",
    tableFrame: "#table-frame",
    controls: "#table-actions",
  },
  // The frame of a reply holds a heading for screen readers and controls; the
  // reader's own bubbles, inside and out; the bar the site keeps on top; a
  // reply in a layout that is not recognised; the composer; the page itself.
  outside: [
    "#turn-fa", "#sr-fa", "#copy-fa", "#nav-title", "#page-button", "#user-bubble-frame", "#user-bubble", "#user-bubble-en",
    "#thread-bar", "#thread-share", "#turn-other", "#p-ar", "#composer-textarea", "#send-button", "#main", "#scroller",
  ],
  kept: "#main-kept",
};

const CLAUDE_PARTS = {
  name: "claude",
  sheet: "#c-markdown-fa",
  site: "body",
  text: ["#c-p-en-start", "#c-h-fa", "#c-li-fa-1", "#c-quote-fa-p", "#c-th-fa", "#c-math", "#c-p-en"],
  link: "#c-link-url",
  inlineCode: "#c-inline-code",
  header: "#c-th-fa",
  units: [
    // A rounded, see-through code block with a header and a pre element inside.
    { frame: "#c-code-frame", unit: "#c-code-group", inside: ["#c-code-label", "#c-code-block", "#c-code", "#c-code-keyword", "#c-code-copy"] },
  ],
  outside: [
    "#c-nav-title", "#c-page-button", "#c-user-bubble", "#c-user", "#c-user-rich-bubble", "#c-user-rich-p", "#c-user-code",
    "#c-ui-p", "#c-input", "#c-send", "#c-scroller",
  ],
};

const GEMINI_PARTS = {
  name: "gemini",
  sheet: "#g-md-fa",
  site: "body",
  text: ["#g-p-en-start", "#g-h-fa", "#g-li-fa-1", "#g-quote-p", "#g-th", "#g-math", "#g-p-en"],
  link: "#g-link",
  inlineCode: "#g-inline-code",
  header: "#g-th",
  units: [{ frame: "#g-code-frame", unit: "#g-code-group", inside: ["#g-code-label", "#g-pre", "#g-code", "#g-code-keyword", "#g-code-copy"] }],
  outside: ["#g-row-new", "#g-row-other", "#g-bubble", "#g-user-p", "#g-user-en", "#g-like", "#g-input", "#g-ui-p", "#g-scroller"],
};

// The answer a reader gives when the browser asks whether Readela may work on
// Gemini. No protocol can answer that question, so the access is given where
// the browser itself keeps it: Chrome's own page of extensions, or Firefox's
// record. Chrome then answers the switch in the popup without asking again,
// as it does for a reader who had allowed it before.
async function allowGemini(name, browser, popupUrl, allowed = true) {
  const origin = "https://gemini.google.com/*";
  const page = await browser.newPage();
  try {
    if (name === "firefox") {
      // The load of this page is not reported by the protocol.
      await page.goto("about:addons", { timeout: 3000 }).catch(() => {});
      await page.evaluate(
        async (id, given, change) => {
          const { ExtensionPermissions } = globalThis.ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
          await ExtensionPermissions[change](id, { origins: [given], permissions: [] }, globalThis.WebExtensionPolicy.getByID(id).extension);
        },
        FIREFOX_ADDON_ID,
        origin,
        allowed ? "add" : "remove",
      );
    } else {
      await page.goto("chrome://extensions/");
      const change = allowed ? "addHostPermission" : "removeHostPermission";
      await page.evaluate((id, given, call) => globalThis.chrome.developerPrivate[call](id, given), new URL(popupUrl).host, origin, change);
    }
  } finally {
    await page.close();
  }
}

// ---------------------------------------------------------------------------
// Theme check, shared by the main suite and the Firefox dark-theme pass

async function checkTheme({ name, ui, page, scheme, emulate, report, choose }) {
  const prepare = async (target) => {
    if (emulate) await target.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await sleep(100);
    const active = await target.evaluate((value) => matchMedia(`(prefers-color-scheme: ${value})`).matches, scheme);
    assert.equal(active, true, `the ${scheme} colour scheme is in effect`);
  };

  await front(ui);
  await prepare(ui);
  await ui.setViewport({ width: 320, height: 640 });
  const shown = await ui.evaluate(() => {
    const pair = (selector) => {
      const element = document.querySelector(selector);
      let background = "rgba(0, 0, 0, 0)";
      for (let node = element; node && /rgba\(0, 0, 0, 0\)|transparent/.test(background); node = node.parentElement) {
        background = getComputedStyle(node).backgroundColor;
      }
      return { color: getComputedStyle(element).color, background };
    };
    return {
      heading: pair("h1"),
      note: pair("#state-note"),
      look: pair("[data-look] > :not(.swatch)"),
      row: pair(".row-name b"),
      value: pair(".row-name span"),
      choice: pair(".cells label:not(:has(input:checked))"),
      chosen: pair(".cells label:not(:first-child):has(input:checked)"),
      place: pair("#place-save"),
      about: pair(".about"),
      link: pair(".pair a"),
      fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    };
  });
  assert.equal(shown.fits, true, "no horizontal overflow at 320px");
  const measured = {};
  for (const [key, colours] of Object.entries(shown)) {
    if (key === "fits") continue;
    const ratio = contrast(rgb(colours.color), rgb(colours.background));
    measured[key] = Math.round(ratio * 100) / 100;
    assert.ok(ratio >= 5, `${key}: contrast ${ratio.toFixed(2)}`);
  }
  (report.popupContrast ??= {})[scheme] = measured;
  await ui.screenshot({ path: path.join(results, `${name}-popup-${scheme}.png`) });
  if (emulate) await ui.emulateMediaFeatures([]);

  await front(page);
  await prepare(page);
  const readable = await page.evaluate(() => {
    const paragraph = document.querySelector("#p-en-start");
    return {
      color: getComputedStyle(paragraph).color,
      background: getComputedStyle(document.body).backgroundColor,
      mark: paragraph.getAttribute("data-readela-dir"),
    };
  });
  assert.equal(readable.mark, "rtl");
  assert.ok(contrast(rgb(readable.color), rgb(readable.background)) >= 4.5, "page text keeps its contrast");
  await page.screenshot({ path: path.join(results, `${name}-fixture-${scheme}.png`) });
  await checkReadingThemes({ name, page, choose, scheme, parts: CHATGPT_PARTS, report });
  if (emulate) await page.emulateMediaFeatures([]);
}

// ---------------------------------------------------------------------------
// The checks

async function runSuite(name, part, browser, popupUrl, input, schemes, report) {
  const steps = [];
  // The part the steps that follow belong to; null for a step of every part.
  let belongs = "reading";
  const begin = async (name, shown = page) => {
    belongs = name;
    // Fixtures opened on the way here are not left in front of the page the
    // part works on: a page out of view gets no animation frames.
    if (belongs === part) await front(shown);
  };
  const step = async (title, body) => {
    if (belongs !== null && belongs !== part) return;
    try {
      await body();
      steps.push({ title, ok: true });
      console.log(`  ok    ${title}`);
    } catch (error) {
      const detail = String(error?.message ?? error).split("\n").slice(0, 16);
      // Where in this file the check stopped.
      const where = String(error?.stack ?? "").split("\n").find((line) => /run\.mjs:\d+/.test(line));
      if (where) detail.push(where.trim());
      steps.push({ title, ok: false, error: detail.join("\n") });
      console.log(`  FAIL  ${title}\n        ${detail.join("\n        ")}`);
    }
  };

  const requests = [];
  const page = await openFixture(browser, requests);
  const popup = await openPopup(browser, popupUrl);
  const popupRequests = [];
  popup.on("request", (request) => popupRequests.push(request.url()));
  await loadPopup(popup, popupUrl);
  await front(page);

  // The popup is a tab here, so what it says about "the page in front" changes
  // as the tabs do, and a message that comes or goes moves the rows below it.
  // A press aimed at a choice just before lands beside it; it is then made
  // again, as a reader would.
  const press = async (target, selector) => {
    const once = () => (input ? target.click(selector) : target.$eval(selector, (element) => element.click()));
    await once();
    if (await target.$eval(selector, (element) => element.type === "radio" && !element.checked)) await once();
  };

  const setPreference = async (action) => {
    await front(popup);
    await action(popup);
    await front(page);
  };
  const choose = (group, value) => setPreference((p) => press(p, `input[name="${group}"][value="${value}"]`));
  const picked = (target) =>
    target.evaluate(() => {
      const value = (group) => document.querySelector(`input[name="${group}"]:checked`).value;
      return {
        direction: value("direction"),
        theme: value("theme"),
        font: value("font"),
        size: value("size"),
        spacing: value("spacing"),
        width: value("width"),
        enabled: document.querySelector("#enabled").checked,
      };
    });
  // The address of the popup once it has been told which tab it acts on.
  let popupAddress = popupUrl;

  await step("the content script runs on the matched address and marks the conversation", async () => {
    await waitForMark(page, "#p-en-start", "rtl");
  });

  await step("right-to-left paragraphs that start with a left-to-right word read right-to-left", async () => {
    const facts = await inspect(page, ["#p-en-start", "#p-ar-en-start", "#p-he-en-start", "#h-fa", "#quote-fa-p"]);
    for (const [selector, fact] of Object.entries(facts)) {
      assert.equal(fact.mark, "rtl", selector);
      assert.equal(fact.direction, "rtl", selector);
      assert.equal(fact.unicodeBidi, "isolate", selector);
    }
    // Visual order: the leading Latin word sits at the right edge, the final full stop at the left.
    assert.ok((await characterLeft(page, "#p-en-start", "R")) > (await characterLeft(page, "#p-en-start", ".", true)));
    assert.ok((await characterLeft(page, "#p-ar-en-start", "P")) > (await characterLeft(page, "#p-ar-en-start", ".", true)));
    assert.ok((await characterLeft(page, "#p-he-en-start", "J")) > (await characterLeft(page, "#p-he-en-start", ".", true)));
  });

  await step("Persian, Arabic and Hebrew paragraphs read right-to-left; English reads left-to-right", async () => {
    const facts = await inspect(page, ["#p-ar", "#p-he", "#p-en", "#h-en", "#p-en-quote", "#user-bubble"]);
    assert.equal(facts["#p-ar"].direction, "rtl");
    assert.equal(facts["#p-he"].direction, "rtl");
    assert.equal(facts["#user-bubble"].direction, "rtl");
    assert.equal(facts["#p-en"].mark, "ltr");
    assert.equal(facts["#h-en"].direction, "ltr");
    // Starts with a Persian word but is an English sentence.
    assert.equal(facts["#p-en-quote"].mark, "ltr");
    assert.ok((await characterLeft(page, "#p-en-quote", "i")) < (await characterLeft(page, "#p-en-quote", ".", true)));
  });

  await step("mixed punctuation and numbers keep their order in a right-to-left paragraph", async () => {
    const facts = await inspect(page, ["#p-punct", "#p-neutral"]);
    assert.equal(facts["#p-punct"].direction, "rtl");
    // Digits stay left-to-right; the closing exclamation mark ends at the left.
    assert.ok((await characterLeft(page, "#p-punct", "2")) < (await characterLeft(page, "#p-punct", "5")));
    assert.ok((await characterLeft(page, "#p-punct", "!")) < (await characterLeft(page, "#p-punct", "2")));
    // A number-only paragraph follows the paragraphs before it.
    assert.equal(facts["#p-neutral"].mark, "rtl");
  });

  await step("lists present as a unit, nested lists decide for themselves, physical indents are mirrored", async () => {
    const facts = await inspect(page, [
      "#ul-fa", "#li-fa-1", "#li-fa-2-p", "#ol-en", "#li-en-1", "#ul-physical", "#ul-en", "#li-en-a", "#quote-fa",
    ]);
    assert.equal(facts["#ul-fa"].direction, "rtl");
    assert.equal(facts["#li-fa-1"].direction, "rtl");
    assert.equal(facts["#li-fa-2-p"].direction, "rtl");
    assert.equal(parseFloat(facts["#ul-fa"].paddingRight), 26);
    assert.equal(parseFloat(facts["#ul-fa"].paddingLeft), 0);
    assert.equal(facts["#ol-en"].direction, "ltr");
    assert.equal(facts["#li-en-1"].direction, "ltr");
    assert.equal(parseFloat(facts["#ol-en"].paddingLeft), 26);
    assert.equal(parseFloat(facts["#ul-physical"].paddingRight), 30, "physical indent moved to the reading start");
    assert.equal(parseFloat(facts["#ul-physical"].paddingLeft), 0);
    assert.equal(facts["#ul-en"].direction, "ltr");
    assert.equal(parseFloat(facts["#ul-en"].paddingLeft), 26);
    assert.deepEqual(facts["#ul-en"].marks.sort(), ["data-readela-dir", "data-readela-top"]);
    assert.equal(parseFloat(facts["#quote-fa"].borderRightWidth), 3, "quotation bar moved to the reading start");
    assert.equal(parseFloat(facts["#quote-fa"].borderLeftWidth), 0);
  });

  await step("tables follow their content; a physically pinned header aligns to the reading start", async () => {
    const facts = await inspect(page, ["#table-fa", "#th-fa", "#td-fa"]);
    assert.equal(facts["#table-fa"].direction, "rtl");
    assert.equal(facts["#th-fa"].direction, "rtl");
    assert.equal(facts["#th-fa"].textAlign, "start");
  });

  await step("code, mathematics and web addresses stay left-to-right and keep their font", async () => {
    const facts = await inspect(page, ["#inline-code", "#code-block", "#code", "#math", "#link-url", "#link-text"]);
    for (const selector of ["#inline-code", "#code-block", "#math", "#link-url"]) {
      assert.equal(facts[selector].direction, "ltr", selector);
    }
    assert.equal(facts["#inline-code"].unicodeBidi, "isolate");
    assert.equal(facts["#link-url"].unicodeBidi, "isolate");
    assert.equal(facts["#code-block"].mark, null);
    assert.deepEqual(facts["#link-text"].marks, []);
    assert.match(facts["#code"].fontFamily, /monospace/);
    // Inline code reads in its own order: "npm" before "react".
    assert.ok((await characterLeft(page, "#inline-code", "n")) < (await characterLeft(page, "#inline-code", "c", true)));
  });

  await step("text content, links and selection are unchanged", async () => {
    const outcome = await page.evaluate((source) => {
      const original = new DOMParser().parseFromString(source, "text/html");
      const paragraph = document.querySelector("#p-inline");
      const selection = getSelection();
      selection.selectAllChildren(paragraph);
      const selected = selection.toString();
      selection.removeAllRanges();
      const link = document.querySelector("#link-url");
      link.scrollIntoView({ block: "center" });
      const box = link.getBoundingClientRect();
      return {
        sameText: document.querySelector("#main").textContent === original.querySelector("#main").textContent,
        sameElements: document.querySelectorAll("#main *").length === original.querySelectorAll("#main *").length,
        selected,
        expected: original.querySelector("#p-inline").textContent,
        href: link.href,
        hit: document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.id,
      };
    }, fixtureSource);
    assert.equal(outcome.sameText, true);
    assert.equal(outcome.sameElements, true);
    assert.equal(outcome.selected, outcome.expected);
    assert.equal(outcome.href, "https://react.dev/learn");
    assert.equal(outcome.hit, "link-url");
  });

  await step("the composer, other editable fields, navigation and page controls are untouched", async () => {
    const facts = await inspect(page, [
      "#prompt-textarea", "#composer-p", "#composer-textarea", "#composer-form", "#send-button", "#nav-title", "#page-button",
    ]);
    for (const [selector, fact] of Object.entries(facts)) assert.deepEqual(fact.marks, [], selector);
    assert.equal(facts["#composer-p"].direction, "ltr");
    await page.click("#composer-textarea");
    await page.keyboard.type(" abc");
    await sleep(200);
    assert.equal(await page.$eval("#composer-textarea", (element) => element.value), "سلام world abc");
    assert.deepEqual((await inspect(page, ["#composer-textarea"]))["#composer-textarea"].marks, []);
  });

  await step("in a right-to-left answer a list of names and a table with right-to-left headings read right-to-left, and left-to-right items and cells keep the order of their own signs", async () => {
    await page.evaluate(() => {
      const turn = document.createElement("div");
      turn.className = "turn";
      turn.id = "turn-terms";
      turn.dataset.messageAuthorRole = "assistant";
      turn.innerHTML = `<p>برای این کار چند زبان پیشنهاد می‌شود:</p>
        <ul id="ul-terms"><li id="term-1">Python</li><li id="term-2">C++</li><li id="term-3">.env</li></ul>
        <ol id="ol-loose"><li><p>تنظیم سرور</p></li><li id="loose-2"><p id="loose-2-p">What next?</p></li></ol>
        <p>مراحل به انگلیسی:</p>
        <ol id="ol-steps"><li id="step-1">Install the package from the registry.</li><li>Run all of the tests twice.</li></ol>
        <table id="table-terms"><thead><tr><th>زبان</th><th>کاربرد</th></tr></thead>
        <tbody><tr><td id="cell-1">C++</td><td id="cell-2" style="text-align: center">Game engines, system tools!</td></tr></tbody></table>`;
      document.querySelector("#composer-form").before(turn);
    });
    await waitForMark(page, "#table-terms", "rtl");
    await waitForMark(page, "#ul-terms", "rtl");
    await waitForMark(page, "#ol-steps", "ltr");
    await page.waitForSelector("#cell-1[data-readela-plain]");
    const plain = (selector) => page.$eval(selector, (element) => element.getAttribute("data-readela-plain"));
    // Firefox already gives a list's items the side of the list ("right"), so
    // there is nothing to hold there; where the text stands is checked below.
    assert.notEqual(await plain("#term-2"), null);
    assert.equal(await plain("#loose-2"), null, "the paragraph in the item holds the text");
    assert.notEqual(await plain("#loose-2-p"), null);
    assert.equal(await plain("#step-1"), null);
    assert.equal(await plain("#cell-2"), "", "a centred cell stays centred");
    assert.ok((await characterLeft(page, "#term-2", "C")) < (await characterLeft(page, "#term-2", "+")));
    assert.ok((await characterLeft(page, "#term-3", ".")) < (await characterLeft(page, "#term-3", "e")));
    assert.ok((await characterLeft(page, "#loose-2-p", "W")) < (await characterLeft(page, "#loose-2-p", "?")));
    assert.ok((await characterLeft(page, "#cell-1", "C")) < (await characterLeft(page, "#cell-1", "+")));
    assert.ok((await characterLeft(page, "#cell-2", "G")) < (await characterLeft(page, "#cell-2", "!")));
    // The text stands at the side the list reads from.
    for (const selector of ["#term-2", "#loose-2-p", "#cell-1"]) {
      const gap = await page.$eval(selector, (element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const padding = parseFloat(getComputedStyle(element).paddingRight) + parseFloat(getComputedStyle(element).borderRightWidth);
        return element.getBoundingClientRect().right - padding - range.getBoundingClientRect().right;
      });
      assert.ok(Math.abs(gap) < 1.5, `${selector}: the text ends ${gap}px from the side its list or table reads from`);
    }
    // An item that turns out to be in the language of the list loses the mark.
    await page.evaluate(() => document.querySelector("#term-1").firstChild.appendData(" برای شروع"));
    await page.waitForFunction(() => !document.querySelector("#term-1").hasAttribute("data-readela-plain"));
    await page.evaluate(() => document.querySelector("#turn-terms").remove());
  });

  await step("streamed text is followed as it arrives", async () => {
    await page.evaluate(() => {
      const turn = document.createElement("div");
      turn.className = "turn";
      turn.id = "turn-stream";
      turn.dataset.messageAuthorRole = "assistant";
      const paragraph = document.createElement("p");
      paragraph.id = "p-stream";
      paragraph.setAttribute("dir", "auto");
      paragraph.textContent = "TypeScript";
      turn.append(paragraph);
      document.querySelector("#composer-form").before(turn);
    });
    await waitForMark(page, "#p-stream", "ltr");
    await page.evaluate(async () => {
      const paragraph = document.querySelector("#p-stream");
      for (const piece of [" یک", " زبان", " برنامه‌نویسی", " است", " که", " روی", " JavaScript", " ساخته", " شده", "."]) {
        paragraph.firstChild.appendData(piece);
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      const list = document.createElement("ul");
      list.id = "ul-stream";
      paragraph.after(list);
      for (const text of ["نوع‌های ایستا", "ابزارهای بهتر"]) {
        const item = document.createElement("li");
        list.append(item);
        for (const word of text.split(" ")) {
          item.append(document.createTextNode(`${word} `));
          await new Promise((resolve) => setTimeout(resolve, 15));
        }
      }
    });
    await waitForMark(page, "#p-stream", "rtl");
    await waitForMark(page, "#ul-stream", "rtl");
    await waitForMark(page, "#ul-stream li:last-child", "rtl");
    assert.equal(
      await page.$eval("#p-stream", (element) => element.textContent),
      "TypeScript یک زبان برنامه‌نویسی است که روی JavaScript ساخته شده.",
    );
  });

  await step("navigation to another conversation is followed", async () => {
    await page.evaluate(() => {
      history.pushState({}, "", "/c/readela-fixture-2");
      for (const turn of document.querySelectorAll("#main .turn")) turn.remove();
      const turn = document.createElement("div");
      turn.className = "turn";
      turn.dataset.messageAuthorRole = "assistant";
      turn.innerHTML =
        '<p id="p-nav-fa" dir="auto">Next.js یک فریم‌ورک برای React است.</p><p id="p-nav-en" dir="auto">It supports server rendering.</p>';
      document.querySelector("#composer-form").before(turn);
    });
    await waitForMark(page, "#p-nav-fa", "rtl");
    await waitForMark(page, "#p-nav-en", "ltr");
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture"));
  });

  await step("a conversation the site kept hidden is read when it is shown, and the one shown before is let go", async () => {
    const marksIn = (selector) =>
      page.$eval(selector, (element) => element.querySelectorAll("[data-readela-dir], [data-readela-top]").length);
    assert.equal(await marksIn("#main-kept"), 0, "while hidden it is not read");
    // The site swaps which conversation is shown and changes the address. No
    // element is added or removed.
    await page.evaluate(() => {
      const [kept, shown] = document.querySelectorAll(".page");
      history.pushState({}, "", "/c/readela-fixture-kept");
      shown.style.display = "none";
      shown.dataset.appShellActivePage = "false";
      kept.style.display = "";
      kept.dataset.appShellActivePage = "true";
    });
    await waitForMark(page, "#kept-p", "ltr");
    assert.equal(await marksIn("#main"), 0, "nothing is left on the conversation that is no longer shown");
    await page.evaluate(() => {
      const [kept, shown] = document.querySelectorAll(".page");
      history.pushState({}, "", "/c/readela-fixture");
      kept.style.display = "none";
      kept.dataset.appShellActivePage = "false";
      shown.style.display = "";
      shown.dataset.appShellActivePage = "true";
    });
    await page.waitForFunction(() => document.querySelector("#main [data-readela-dir]") !== null, { polling: 200 });
    await page.waitForFunction(() => document.querySelector("#main-kept [data-readela-dir], #main-kept [data-readela-top]") === null, { polling: 200 });
  });

  await step("an explicit direction overrides the automatic decision; code stays left-to-right", async () => {
    await page.reload({ waitUntil: "load" });
    await waitForMark(page, "#p-en-start", "rtl");
    await setPreference((p) => press(p, 'input[name="direction"][value="rtl"]'));
    await waitForMark(page, "#p-en", "rtl");
    let facts = await inspect(page, ["#p-en", "#ul-en", "#code-block", "#inline-code"]);
    assert.equal(facts["#p-en"].direction, "rtl");
    assert.equal(facts["#ul-en"].direction, "rtl");
    assert.equal(facts["#code-block"].direction, "ltr");
    assert.equal(facts["#inline-code"].direction, "ltr");
    await setPreference((p) => press(p, 'input[name="direction"][value="ltr"]'));
    await waitForMark(page, "#p-en-start", "ltr");
    facts = await inspect(page, ["#p-en-start", "#ul-fa"]);
    assert.equal(facts["#p-en-start"].direction, "ltr");
    assert.equal(facts["#ul-fa"].direction, "ltr");
    assert.equal(parseFloat(facts["#ul-fa"].paddingLeft), 26);
    await setPreference((p) => press(p, 'input[name="direction"][value="auto"]'));
    await waitForMark(page, "#p-en-start", "rtl");
    await waitForMark(page, "#p-en", "ltr");
  });

  let before;
  await step("font, size and line spacing apply to prose and leave code in its own font", async () => {
    before = await inspect(page, ["#p-en-start", "#code", "#h-fa", "#li-fa-1"]);
    await choose("font", "sans");
    await choose("size", "125");
    await choose("spacing", "2.0");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-readela-spacing") === "2.0");
    const after = await inspect(page, ["#p-en-start", "#code", "#h-fa", "#li-fa-1", "#ul-fa", "#code-block"]);
    assert.match(after["#p-en-start"].fontFamily, /^"?Readela Sans Arabic Text"?, "?Readela Sans Latin"?, system-ui/);
    assert.notEqual(after["#p-en-start"].fontFamily, before["#p-en-start"].fontFamily);
    assert.equal(after["#code"].fontFamily, before["#code"].fontFamily);
    assert.equal(Number(after["#p-en-start"].zoom), 1.25);
    assert.equal(Number(after["#ul-fa"].zoom), 1.25);
    assert.equal(Number(after["#code-block"].zoom), 1.25);
    assert.equal(Number(after["#li-fa-1"].zoom), 1, "scale is applied once, on the outermost block");
    assert.equal(
      Math.round(parseFloat(after["#p-en-start"].lineHeight) / parseFloat(after["#p-en-start"].fontSize) * 10) / 10,
      2,
    );
    const widths = await page.evaluate(() => ({
      paragraph: document.querySelector("#p-en-start").getBoundingClientRect().right,
      main: document.querySelector("#main").getBoundingClientRect().right,
      scroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    }));
    assert.ok(widths.paragraph <= widths.main + 1, "scaled text still fits its column");
    assert.equal(widths.scroll, true, "no horizontal scrolling introduced");
  });

  await step("text width: narrow, wide or as wide as there is room, in the middle of the column, with its tables and code; in a small window the text is never wider than the window", async () => {
    const measured = () =>
      page.evaluate(() => {
        const box = (selector) => {
          const { left, right, width } = document.querySelector(selector).getBoundingClientRect();
          return { left: Math.round(left), right: Math.round(right), width: Math.round(width), middle: (left + right) / 2 };
        };
        const scroller = document.querySelector("#scroller");
        return {
          reply: box("#md-fa"),
          text: box("#p-en-start"),
          table: box("#table-scroll"),
          code: box("#code-block"),
          own: box("#user-bubble-frame"),
          composer: box("#composer-textarea"),
          room: scroller.clientWidth,
          left: Math.round(scroller.getBoundingClientRect().left),
          sideways: scroller.scrollWidth > scroller.clientWidth,
        };
      });
    const settled = async (width) => {
      await page.waitForFunction((value) => document.documentElement.getAttribute("data-readela-width") === value, {}, width === "page" ? null : width);
      await sleep(250);
      return measured();
    };
    // The conversation has room beside its column, as it has on the site in a
    // window of this size.
    const roomy = await page.addStyleTag({ content: ROOMY });
    await page.setViewport({ width: 1500, height: 900 });
    await sleep(200);
    const before = await measured();
    const widths = {};
    for (const width of ["narrow", "wide", "full"]) {
      await choose("width", width);
      const now = await settled(width);
      widths[width] = now.reply.width;
      assert.equal(now.sideways, false, `${width}: nothing to scroll sideways`);
      assert.ok(Math.abs(now.reply.middle - before.reply.middle) <= 1, `${width}: ${now.reply.middle} against ${before.reply.middle}`);
      assert.ok(now.reply.left >= now.left && now.reply.right <= now.left + now.room, `${width}: inside the conversation`);
      // What is in the reply goes with it, and nothing else moves.
      // This site sets a table a little wider than its text, on both sides.
      for (const part of ["table", "code"]) assert.equal(now[part].width - now.reply.width, before[part].width - before.reply.width, `${width}: ${part}`);
      assert.deepEqual([now.own, now.composer], [before.own, before.composer], `${width}: the reader's own messages and the composer`);
      await page.screenshot({ path: path.join(results, `${name}-width-${width}.png`) });
    }
    assert.ok(widths.narrow < before.reply.width || before.reply.width <= 576, `narrow ${widths.narrow} of ${before.reply.width}`);
    assert.equal(widths.narrow, Math.min(576, before.reply.width));
    assert.ok(widths.wide > before.reply.width && widths.wide <= 960, `wide ${widths.wide} of ${before.reply.width}`);
    assert.ok(widths.full > widths.wide, `full ${widths.full} against ${widths.wide}`);

    // The window becomes small, and large again: the text follows.
    await page.setViewport({ width: 480, height: 800 });
    const small = await settled("full");
    assert.equal(small.sideways, false);
    assert.ok(small.reply.right <= small.left + small.room, `${small.reply.right} of ${small.room}`);
    await page.screenshot({ path: path.join(results, `${name}-width-full-small.png`) });
    await page.setViewport({ width: 1500, height: 900 });
    await page.waitForFunction((width) => Math.abs(document.querySelector("#md-fa").getBoundingClientRect().width - width) <= 1, {}, widths.full);

    // Off, and Original, give the site's own width back and leave nothing.
    await choose("width", "page");
    const after = await settled("page");
    assert.deepEqual(after, before);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.style.getPropertyValue("--readela-room"), document.querySelectorAll("[data-readela-column]").length]), ["", 0]);
    await roomy.evaluate((element) => element.remove());
    await page.setViewport({ width: 1100, height: 900 });
  });

  await step("line spacing is 1.5, 1.75 or 2.0 for reading text in every script, and an earlier choice is read as the one beside it", async () => {
    const ratio = (fact) => Math.round((parseFloat(fact.lineHeight) / parseFloat(fact.fontSize)) * 100) / 100;
    // A paragraph that begins with an English word, an English one, a Persian
    // heading, a list item, a quotation and a table cell.
    const reading = ["#p-en-start", "#p-en", "#h-fa", "#li-fa-1", "#quote-fa-p", "#td-fa", "#p-tokens"];
    // What keeps its own: a code block, its code, and a formula's own box.
    const kept = ["#code-block", "#code", "#block-code"];
    await choose("spacing", "page");
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-spacing"));
    const original = await inspect(page, [...reading, ...kept]);
    assert.deepEqual(
      await popup.evaluate(() => [...document.querySelectorAll('input[name="spacing"]')].map((input) => `${input.value}:${input.getAttribute("aria-label")}`)),
      ["page:Original", "1.5:1.5", "1.75:1.75", "2.0:2.0"],
    );
    for (const spacing of ["1.5", "1.75", "2.0"]) {
      await choose("spacing", spacing);
      await page.waitForFunction((value) => document.documentElement.getAttribute("data-readela-spacing") === value, {}, spacing);
      const facts = await inspect(page, [...reading, ...kept]);
      for (const selector of reading) assert.equal(ratio(facts[selector]), Number(spacing), `${selector} at ${spacing}`);
      for (const selector of kept) assert.equal(facts[selector].lineHeight, original[selector].lineHeight, `${selector} keeps its own spacing at ${spacing}`);
    }
    // A choice stored by an earlier build of this version is read as the one beside it.
    for (const [earlier, now] of [["1.6", "1.5"], ["1.9", "1.75"], ["2.2", "2.0"]]) {
      await popup.evaluate(async (value) => {
        const extension = globalThis.browser ?? globalThis.chrome;
        const stored = (await extension.storage.local.get("readela.preferences"))["readela.preferences"];
        await extension.storage.local.set({ "readela.preferences": { ...stored, spacing: value } });
      }, earlier);
      await page.waitForFunction((value) => document.documentElement.getAttribute("data-readela-spacing") === value, {}, now);
      await loadPopup(popup, popupUrl);
      assert.equal((await picked(popup)).spacing, now, earlier);
    }
    assert.equal(ratio((await inspect(page, ["#p-en-start"]))["#p-en-start"]), 2);
    await choose("spacing", "2.0");
  });

  await step("Readela Sans is Inter for Latin text and Vazirmatn for Arabic script, with a true italic; other scripts, code and mathematics keep their fonts", async () => {
    // Text is measured on a canvas that is never added to the page. A face
    // that is in use changes the width of the text it covers and of no other;
    // an italic or a weight the font really has changes it again, while one
    // the browser only imitates leaves the widths as they are.
    const measured = await page.evaluate(async () => {
      const context = document.createElement("canvas").getContext("2d");
      const width = (font, text) => {
        context.font = font;
        return context.measureText(text).width;
      };
      const uses = (family, text) => width(`40px "${family}", monospace`, text) !== width("40px monospace", text);
      const latin = (style, text) => width(`${style} 40px "Readela Sans Latin", monospace`, text);
      const arabic = (style, text) => width(`${style} 40px "Readela Sans Arabic", monospace`, text);
      const samples = {
        latin: "Hello world 123",
        accented: "Zażółć gęślą jaźń",
        persian: "سلام",
        arabic: "مرحبا",
        hebrew: "שלום",
      };
      const ready = () =>
        uses("Readela Sans Latin", samples.latin) &&
        uses("Readela Sans Arabic", samples.persian) &&
        uses("Readela Sans Arabic Text", samples.persian) &&
        latin("italic 400", "emphasised words") !== latin("400", "emphasised words");
      const deadline = Date.now() + 10000;
      while (!ready() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
      const facts = {};
      for (const [name, text] of Object.entries(samples)) {
        facts[name] = [uses("Readela Sans Latin", text) ? "Inter" : "-", uses("Readela Sans Arabic", text) ? "Vazirmatn" : "-"].join(" ");
      }
      facts.italic = latin("italic 400", "emphasised words") !== latin("400", "emphasised words");
      facts.medium = latin("500", "strong words") !== latin("400", "strong words");
      facts.bold = latin("700", "strong words") !== latin("500", "strong words");
      facts.boldItalic = latin("italic 700", "both at once") !== latin("700", "both at once");
      facts.arabicBold = arabic("700", "متن پررنگ") !== arabic("400", "متن پررنگ");
      // The face for right-to-left text: the same script, and with it the
      // space and the marks of a sentence, which the other face leaves to
      // Inter. Never a Latin letter or a digit.
      const inText = (text) => [uses("Readela Sans Arabic", text), uses("Readela Sans Arabic Text", text)].join(" ");
      facts.textFace = { persian: inText(samples.persian), space: inText("   "), marks: inText("(.:!)"), latin: inText("Hello"), digits: inText("123") };
      // Inter is declared without its kerning, Vazirmatn with its own: asking
      // the canvas to leave kerning out changes the width of Persian text
      // and not of Latin text, which has none to leave out.
      const kerned = (family, text) => {
        context.font = `40px "${family}", monospace`;
        context.fontKerning = "none";
        const without = context.measureText(text).width;
        context.fontKerning = "auto";
        return context.measureText(text).width !== without;
      };
      facts.kerning = {
        latin: kerned("Readela Sans Latin", "AVAVAV To Ty We Yo, r. LT"),
        arabic: kerned("Readela Sans Arabic", "نمونهٔ متن فارسی"),
        arabicText: kerned("Readela Sans Arabic Text", "نمونهٔ متن فارسی"),
      };
      return facts;
    });
    assert.deepEqual(measured, {
      latin: "Inter -",
      accented: "Inter -",
      persian: "- Vazirmatn",
      arabic: "- Vazirmatn",
      hebrew: "- -",
      italic: true,
      medium: true,
      bold: true,
      boldItalic: true,
      arabicBold: true,
      textFace: { persian: "true true", space: "false true", marks: "false true", latin: "false false", digits: "false false" },
      kerning: { latin: false, arabic: true, arabicText: true },
    });

    // What the choice touches and what it leaves alone, against Original.
    const typography = (selectors) =>
      page.evaluate(
        (list) =>
          Object.fromEntries(
            list.map((selector) => {
              const element = document.querySelector(selector);
              const style = getComputedStyle(element);
              // The nearest thing Readela gave a direction: a block, or a web address kept whole.
              const marked = element.closest("[data-readela-dir], [data-readela-ltr]");
              const reads = marked === null || marked.hasAttribute("data-readela-ltr") ? "ltr" : marked.getAttribute("data-readela-dir");
              return [selector, { family: style.fontFamily, style: style.fontStyle, weight: Number(style.fontWeight), reads }];
            }),
          ),
        selectors,
      );
    const reading = ["#p-en", "#p-en-start", "#h-fa", "#li-fa-1", "#td-fa", "#link-text", "#en-em", "#en-strong", "#en-both", "#fa-strong", "#fa-latin", "#user-bubble"];
    const own = ["#code", "#block-code", "#block-label", "#nested-code", "#nested-label", "#inline-code", "#token-fn", "#token-kbd", "#token-samp", "#td-code", "#math"];
    await choose("font", "page");
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-font"));
    const original = await typography([...reading, ...own]);
    await choose("font", "sans");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-readela-font") === "sans");
    const sans = await typography([...reading, ...own]);
    // The fonts follow the direction Readela gave the block: in right-to-left
    // text the Arabic-script face that also draws the space, elsewhere the
    // one that leaves it to Inter.
    assert.deepEqual(
      Object.fromEntries(["#h-fa", "#li-fa-1", "#p-en-start", "#p-en"].map((selector) => [selector, sans[selector].reads])),
      { "#h-fa": "rtl", "#li-fa-1": "rtl", "#p-en-start": "rtl", "#p-en": "ltr" },
    );
    for (const selector of reading) {
      const first = sans[selector].reads === "rtl" ? "Readela Sans Arabic Text" : "Readela Sans Arabic";
      assert.match(sans[selector].family, new RegExp(`^"?${first}"?, "?Readela Sans Latin"?, system-ui`), selector);
      assert.doesNotMatch(original[selector].family, /Readela Sans/, `Original leaves ${selector} to the page`);
      assert.deepEqual(
        { style: sans[selector].style, weight: sans[selector].weight },
        { style: original[selector].style, weight: original[selector].weight },
        `${selector} keeps its emphasis`,
      );
    }
    for (const selector of own) assert.equal(sans[selector].family, original[selector].family, `${selector} keeps its own font`);
    assert.equal(sans["#en-em"].style, "italic");
    assert.ok(sans["#en-strong"].weight >= 600 && sans["#fa-strong"].weight >= 600);
    await page.evaluate(() => document.querySelector("#p-type").scrollIntoView({ block: "center" }));
    await page.screenshot({ path: path.join(results, `${name}-readela-sans.png`) });
  });

  await step("preferences persist: a reloaded page and a reopened popup show the saved choices", async () => {
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-readela-size") === "125");
    await waitForMark(page, "#p-en-start", "rtl");
    const rootMarks = await page.evaluate(() => ({
      font: document.documentElement.getAttribute("data-readela-font"),
      spacing: document.documentElement.getAttribute("data-readela-spacing"),
    }));
    assert.deepEqual(rootMarks, { font: "sans", spacing: "2.0" });
    await loadPopup(popup, popupUrl);
    await popup.waitForFunction(() => document.querySelector('input[name="size"]:checked')?.value === "125");
    assert.deepEqual(await picked(popup), {
      direction: "auto", theme: "page", font: "sans", size: "125", spacing: "2.0", width: "page", enabled: true,
    });
    await front(page);
  });

  await step("turning Readela off restores the page and keeps page-owned changes made meanwhile", async () => {
    // The page changes two of its own attributes while Readela is on.
    await page.evaluate(() => {
      document.querySelector("#p-ar").setAttribute("dir", "rtl");
      document.querySelector("#p-he").style.color = "rgb(1, 2, 3)";
    });
    await setPreference((p) => press(p, "#enabled"));
    await page.waitForFunction(() => document.querySelector("[data-readela-dir]") === null);
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 });
    const state = await page.evaluate((source) => {
      const original = new DOMParser().parseFromString(source, "text/html");
      const strip = (html) => html.replace(/\s+/g, " ");
      const live = document.querySelector("#turn-fa").cloneNode(true);
      return {
        sameMarkup: strip(live.innerHTML) === strip(original.querySelector("#turn-fa").innerHTML),
        rootAttributes: document.documentElement.getAttributeNames().sort(),
        pageDir: document.querySelector("#p-ar").getAttribute("dir"),
        pageColour: document.querySelector("#p-he").style.color,
      };
    }, fixtureSource);
    assert.equal(state.sameMarkup, true, "markup of the first reply is byte-for-byte the page's own");
    assert.deepEqual(state.rootAttributes, ["dir", "lang"]);
    assert.equal(state.pageDir, "rtl");
    assert.equal(state.pageColour, "rgb(1, 2, 3)");
    const facts = await inspect(page, ["#p-en-start", "#ul-physical", "#quote-fa", "#p-en"]);
    // Back to the page's own first-strong handling and physical layout.
    assert.equal(facts["#p-en-start"].unicodeBidi, "plaintext");
    assert.equal(parseFloat(facts["#ul-physical"].paddingLeft), 30);
    assert.equal(parseFloat(facts["#quote-fa"].borderLeftWidth), 3);
    assert.equal(Number(facts["#p-en"].zoom), 1);
  });

  await step("while off, new content is left alone (observers are released)", async () => {
    await page.evaluate(() => {
      const paragraph = document.createElement("p");
      paragraph.id = "p-while-off";
      paragraph.textContent = "React در حالت خاموش";
      document.querySelector("#turn-other").append(paragraph);
    });
    await sleep(400);
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 });
  });

  await step("repeated enabling and disabling does not stack anything", async () => {
    for (let round = 0; round < 4; round += 1) {
      await setPreference((p) => press(p, "#enabled"));
      await waitForMark(page, "#p-while-off", "rtl");
      await setPreference((p) => press(p, "#enabled"));
      await page.waitForFunction(() => document.querySelector("[data-readela-dir]") === null);
    }
    await page.evaluate(() => {
      const paragraph = document.createElement("p");
      paragraph.id = "p-after-rounds";
      paragraph.textContent = "Vue هم یک فریم‌ورک است";
      document.querySelector("#turn-other").append(paragraph);
    });
    await sleep(400);
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 }, "no observer survived being turned off");
    await setPreference((p) => press(p, "#enabled"));
    await waitForMark(page, "#p-after-rounds", "rtl");
    const counts = await page.evaluate(() => ({
      mirrored: document.querySelectorAll("[data-readela-mirror]").length,
      physicalStyle: document.querySelector("#ul-physical").getAttribute("style"),
    }));
    assert.equal(counts.mirrored, 2);
    assert.equal(counts.physicalStyle.match(/--readela-padding-start/g).length, 1);
  });

  await step("the Original look returns every setting but the direction to the page's own presentation and keeps Readela on", async () => {
    await setPreference((p) => press(p, '[data-look="original"]'));
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-size"));
    const state = await page.evaluate(() => ({
      root: document.documentElement.getAttributeNames().filter((name) => name.startsWith("data-readela")),
      zoom: getComputedStyle(document.querySelector("#p-en-start")).zoom,
      mark: document.querySelector("#p-en-start").getAttribute("data-readela-dir"),
    }));
    assert.deepEqual(state, { root: [], zoom: "1", mark: "rtl" });
    assert.deepEqual(await picked(popup), {
      direction: "auto", theme: "page", font: "page", size: "page", spacing: "page", width: "page", enabled: true,
    });
    assert.equal(await popup.$eval("#status", (element) => element.textContent), "", "a change that is stored says nothing");
  });

  await step("Original direction leaves the page's own direction alone while other aspects still apply", async () => {
    await choose("direction", "page");
    await choose("size", "110");
    await page.waitForFunction(
      () =>
        document.documentElement.getAttribute("data-readela-size") === "110" &&
        document.querySelector("[data-readela-dir]") === null,
    );
    const facts = await inspect(page, ["#p-en-start", "#p-en"]);
    assert.equal(facts["#p-en-start"].mark, null);
    assert.equal(facts["#p-en-start"].unicodeBidi, "plaintext", "the page's own first-strong handling");
    assert.equal(facts["#p-en-start"].top, true, "still a reading block for the other aspects");
    assert.equal(Number(facts["#p-en-start"].zoom), 1.1);
    assert.equal(Number(facts["#p-en"].zoom), 1.1);
    assert.equal((await footprint(page)).customProperties, 0, "nothing is mirrored");
    await choose("direction", "auto");
    await choose("size", "page");
    await waitForMark(page, "#p-en-start", "rtl");
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-size"));
  });

  // -------------------------------------------------------------------------
  // The saved place, operated from the installed popup

  const tabOf = (site) =>
    popup.evaluate(async (wanted) => {
      const extension = globalThis.browser ?? globalThis.chrome;
      for (const tab of await extension.tabs.query({})) {
        try {
          const answer = await extension.tabs.sendMessage(tab.id, { readelaMark: "status" });
          if (answer?.site === wanted) return tab.id;
        } catch {
          // Not a page this extension runs on.
        }
      }
      return null;
    }, site);
  const storedMarks = () =>
    popup.evaluate(async () => {
      const extension = globalThis.browser ?? globalThis.chrome;
      return (await extension.storage.local.get("readela.marks"))["readela.marks"] ?? null;
    });
  const places = (target) =>
    target.evaluate(() =>
      [...document.querySelectorAll("[data-readela-mark]")].map(
        (element) => `${element.id}:${element.getAttribute("data-readela-mark")}`,
      ),
    );
  const waitForPlace = (target, id, quality = "exact") =>
    target.waitForFunction(
      (i, q) =>
        document.querySelectorAll("[data-readela-mark]").length === 1 &&
        document.getElementById(i)?.getAttribute("data-readela-mark") === q,
      { timeout: 8000, polling: 200 },
      id,
      quality,
    );
  const waitForNoPlace = (target) =>
    target.waitForFunction(() => document.querySelector("[data-readela-mark]") === null, { timeout: 8000, polling: 200 });
  const SAVED = ["Place saved.", "Your place is now here."];
  const waitForNote = async (text, timeout = 8000) => {
    try {
      // Polled on a timer: the popup's tab is not always the one in front,
      // and a tab in the background gets no animation frames to poll on.
      await popup.waitForFunction(
        (wanted) => wanted.some((t) => document.querySelector("#place-note").textContent.startsWith(t)),
        { timeout, polling: 200 },
        [text].flat(),
      );
    } catch {
      const shown = await popup.$eval("#place-note", (element) => element.textContent);
      throw new Error(`the popup says "${shown}" instead of "${text}"`);
    }
  };
  const waitForPageNote = (text) =>
    popup.waitForFunction((t) => document.querySelector("#state-note").textContent === t, { timeout: 12000, polling: 200 }, text);
  const placeButton = async (button, target = page) => {
    await front(popup);
    await press(popup, `#place-${button}`);
    await front(target);
  };
  const buttons = () =>
    popup.evaluate(() => ({
      save: document.querySelector("#place-save-text").textContent,
      saveOff: document.querySelector("#place-save").getClientRects().length === 0,
      returnOff: document.querySelector("#place-return").getClientRects().length === 0,
      clearOff: document.querySelector("#place-clear").getClientRects().length === 0,
    }));
  // The conversation scrolls in a region of its own; these move it at once.
  const scrollTop = (target = page, selector = "#scroller") => target.$eval(selector, (element) => element.scrollTop);
  // To the start, to the end, or to a distance from the start. A region laid
  // out from its end counts scrollTop from 0 at the end into negative numbers.
  const scrollTo = (value, target = page, selector = "#scroller") =>
    target.$eval(
      selector,
      (element, to) => {
        const range = element.scrollHeight - element.clientHeight;
        const reversed = getComputedStyle(element).flexDirection === "column-reverse";
        const offset = to === "start" ? 0 : to === "end" ? range : to;
        element.scrollTop = reversed ? offset - range : offset;
      },
      value,
    );
  const state = () =>
    popup.evaluate(() => [document.querySelector("#place-save-text").textContent, document.querySelector("#place-total").textContent].filter(Boolean).join(" · "));
  const waitForState = async (text, timeout = 8000) => {
    try {
      await popup.waitForFunction(
        (t) =>
          [document.querySelector("#place-save-text").textContent, document.querySelector("#place-total").textContent]
            .filter(Boolean)
            .join(" · ")
            .startsWith(t),
        { timeout, polling: 200 },
        text,
      );
    } catch {
      throw new Error(`the popup says "${await state()}" instead of "${text}"`);
    }
  };
  // Put a block `offset` pixels below the top edge of the scrolling region.
  const putAt = (id, offset, target = page, selector = "#scroller") =>
    target.evaluate(
      (i, o, s) => {
        const scroller = document.querySelector(s);
        const box = document.getElementById(i).getBoundingClientRect();
        scroller.scrollTop += box.top - scroller.getBoundingClientRect().top - o;
      },
      id,
      offset,
      selector,
    );
  const select = (id, target = page) =>
    target.evaluate((i) => {
      const element = document.getElementById(i);
      element.scrollIntoView({ block: "center" });
      getSelection().selectAllChildren(element);
    }, id);
  const inView = (id, target = page, selector = "#scroller") =>
    target.evaluate(
      (i, s) => {
        const element = document.getElementById(i);
        if (element === null) return false;
        const frame = document.querySelector(s).getBoundingClientRect();
        const box = element.getBoundingClientRect();
        const covers = [...document.querySelectorAll(".bar, .chat-header-band")]
          .map((cover) => cover.getBoundingClientRect())
          .filter((cover) => cover.height > 0 && cover.top <= frame.top + 8 && cover.bottom > frame.top && cover.right > frame.left && cover.left < frame.right);
        const clear = Math.max(0, frame.top, ...covers.map((cover) => cover.bottom));
        return box.top >= clear + 7 && box.top <= Math.min(innerHeight, frame.bottom) - Math.min(box.height, 24);
      },
      id,
      selector,
    );
  const bar = (id) =>
    page.evaluate((i) => {
      const element = document.getElementById(i);
      const before = getComputedStyle(element, "::before");
      return {
        width: parseFloat(before.width),
        left: before.left,
        right: before.right,
        colour: before.backgroundColor,
        image: before.backgroundImage,
        tint: getComputedStyle(element).backgroundColor,
      };
    }, id);
  // A paragraph the site rendered again: a new element with the same text.
  const rerender = (id) =>
    page.evaluate((i) => {
      const old = document.getElementById(i);
      const fresh = document.createElement("p");
      fresh.id = old.id;
      fresh.className = old.className;
      fresh.setAttribute("dir", "auto");
      fresh.textContent = old.textContent;
      old.replaceWith(fresh);
    }, id);

  popupAddress = `${popupUrl}?tab=${await tabOf("ChatGPT")}`;
  await begin("bookmark");

  await step("Save place saves the response paragraph that holds the selection, as matching metadata only", async () => {
    const tab = await tabOf("ChatGPT");
    assert.ok(Number.isInteger(tab), "the popup can reach the page without a tabs permission");
    await loadPopup(popup, popupAddress);
    await waitUntilShown(popup, "#place-save");
    assert.deepEqual(await buttons(), { save: "Save my place", saveOff: false, returnOff: true, clearOff: true });
    assert.equal(await state(), "Save my place · none");
    // Under the buttons: nothing, until an action has something to say.
    const said = () =>
      popup.evaluate(() => {
        const note = document.querySelector("#place-note");
        const buttons = document.querySelector(".actions").getBoundingClientRect();
        const box = note.getBoundingClientRect();
        return { text: note.textContent, warning: note.dataset.kind === "warning", underButtons: note.textContent === "" || box.top >= buttons.bottom };
      });
    assert.deepEqual(await said(), { text: "", warning: false, underButtons: true });
    assert.deepEqual(await popup.evaluate(() => [...document.querySelectorAll(".actions .main")].filter((button) => !button.hidden).map((button) => button.textContent)), ["Save my place"]);

    await select("p-en");
    await placeButton("save");
    await waitForPlace(page, "p-en");
    await waitForNote(SAVED);
    assert.deepEqual(await buttons(), { save: "Move here", saveOff: false, returnOff: false, clearOff: false });
    assert.equal(await state(), "Move here · 1 conversation");
    assert.deepEqual(await said(), { text: "Place saved. It has the same mark on the page.", warning: false, underButtons: true }, "what was done is said under the buttons");
    assert.deepEqual(await popup.evaluate(() => [...document.querySelectorAll(".actions .main")].filter((button) => !button.hidden).map((button) => button.textContent)), ["Return to my place"]);
    // Opened again, the popup says what holds for the conversation now.
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    assert.equal((await said()).text, "");

    const shown = await bar("p-en");
    assert.equal(shown.width, 10, "a ribbon that is seen");
    assert.equal(parseFloat(shown.left), -22, "before the leading edge of a left-to-right paragraph");
    assert.ok(isColour(shown.colour, PAGE_MARK.mark), shown.colour);
    assert.notEqual(shown.tint, "rgba(0, 0, 0, 0)", "the saved block is tinted");

    const stored = await storedMarks();
    assert.equal(stored.version, 2);
    assert.equal(stored.items.length, 1);
    const [item] = stored.items;
    assert.deepEqual(Object.keys(item).sort(), ["a", "b", "f", "i", "k", "m", "n", "p", "s", "t"]);
    for (const key of ["a", "b", "f", "k", "m"]) assert.match(item[key], /^[0-9a-f]{16}$/, key);
    assert.deepEqual({ s: item.s, t: item.t, i: item.i, n: item.n }, { s: null, t: "p", i: 1, n: null });
    assert.ok(Number.isInteger(item.p) && item.p > 0 && item.p < 1000, `position ${item.p}`);
    assert.doesNotMatch(
      JSON.stringify(stored),
      /Hooks|state|chatgpt|fixture|turn-en|readela-|https?:/i,
      "no readable text, address or site identifier is stored",
    );
    // The conversation the site keeps hidden holds the same paragraph in a turn
    // with the same key. It is not the conversation shown, so it is not read.
    assert.deepEqual(await places(page), ["p-en:exact"]);
    assert.equal(await page.$eval("#main-kept", (element) => element.querySelector("[data-readela-mark], [data-readela-dir], [data-readela-top]")), null);
  });

  await step("without a selection the first paragraph that begins clearly below the site's bar is saved; a selection says exactly which", async () => {
    await page.setViewport({ width: 1100, height: 520 });
    await page.evaluate(() => getSelection().removeAllRanges());
    // At the very beginning the heading kept for screen readers comes first in
    // the document. It is not something a reader reads, so the real heading is saved.
    await scrollTo("start");
    assert.equal((await buttons()).save, "Move here");
    await placeButton("save");
    await waitForPlace(page, "h-fa");
    await waitForNote(SAVED);
    assert.equal((await storedMarks()).items[0].t, "h");
    assert.equal(await state(), "Move here · 1 conversation", "an update does not add to the count");

    // The bar the site keeps on top covers the first paragraph and the top of
    // the second. The second is technically in view and its beginning is not:
    // the first paragraph that begins clearly below the bar is the one saved.
    await putAt("p-punct", 34);
    const under = await page.evaluate(() => {
      const edge = document.querySelector("#thread-bar").getBoundingClientRect().bottom;
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      return {
        first: box("p-en-start").bottom <= edge,
        secondBegins: box("p-punct").top < edge,
        secondShows: box("p-punct").bottom > edge,
        thirdBegins: box("p-inline").top - edge,
      };
    });
    assert.deepEqual({ ...under, thirdBegins: under.thirdBegins >= 8 }, { first: true, secondBegins: true, secondShows: true, thirdBegins: true });
    await placeButton("save");
    await waitForPlace(page, "p-inline");
    assert.deepEqual(await places(page), ["p-inline:exact"]);
    assert.equal((await storedMarks()).items.length, 1);

    // A paragraph that begins just below the bar, inside the small margin kept
    // clear of it, is passed over too; one that begins clear of the margin is taken.
    await putAt("p-punct", 47);
    await placeButton("save");
    await waitForNote(SAVED);
    assert.deepEqual(await places(page), ["p-inline:exact"]);
    await putAt("p-punct", 56);
    await placeButton("save");
    await waitForPlace(page, "p-punct");
    assert.equal(parseFloat((await bar("p-punct")).right), -22, "on the leading edge of a right-to-left paragraph");

    // A selection in view says exactly which paragraph, also one that begins under the bar.
    await putAt("p-en-start", 30);
    await page.evaluate(() => getSelection().selectAllChildren(document.querySelector("#p-en-start")));
    await placeButton("save");
    await waitForPlace(page, "p-en-start");

    // A selection in the reader's own message is not a response paragraph;
    // the bubble is the site's and nothing in it is saved or marked.
    await page.evaluate(() => getSelection().selectAllChildren(document.querySelector("#user-bubble")));
    await putAt("p-inline", 60);
    await placeButton("save");
    await waitForPlace(page, "p-inline");
    assert.equal(await page.$eval("#user-bubble-frame", (element) => element.querySelector("[data-readela-mark]")), null);
    await page.evaluate(() => getSelection().removeAllRanges());
    assert.equal(await state(), "Move here · 1 conversation");
  });

  await step("identical paragraphs that cannot be told apart are not saved, and the place saved before is kept", async () => {
    const before = await storedMarks();
    await select("p-same-2");
    await placeButton("save");
    await waitForNote("This paragraph looks the same as another one. Choose a different paragraph.");
    assert.deepEqual(await storedMarks(), before);
    assert.deepEqual(await places(page), ["p-inline:exact"]);
    assert.deepEqual(await buttons(), { save: "Move here", saveOff: false, returnOff: false, clearOff: false });
    await page.evaluate(() => getSelection().removeAllRanges());
  });

  await step("Return brings the place into view, says so only once it is there, and makes it easy to find", async () => {
    await scrollTo("end");
    assert.equal(await inView("p-inline"), false);
    await placeButton("return");
    await waitForNote("You are back at your place.");
    // The popup said so after the fact: the place is there to be read already,
    // its beginning below the bar the site keeps on top and not far below it.
    assert.equal(await inView("p-inline"), true);
    const landed = await page.evaluate(() => {
      const bar = document.querySelector("#thread-bar").getBoundingClientRect().bottom;
      const frame = document.querySelector("#scroller").getBoundingClientRect();
      return { below: document.querySelector("#p-inline").getBoundingClientRect().top - bar, room: frame.bottom - bar };
    });
    assert.ok(landed.below >= 8 && landed.below <= landed.room * 0.25 + 12, `${landed.below}px below the bar, of ${landed.room}px`);
    const emphasis = await page.evaluate(() => {
      const element = document.querySelector("#p-inline");
      const style = getComputedStyle(element);
      return {
        flash: element.hasAttribute("data-readela-flash"),
        outline: `${style.outlineStyle} ${parseFloat(style.outlineWidth)}`,
        animation: style.animationName,
      };
    });
    assert.deepEqual(emphasis, { flash: true, outline: "solid 3", animation: "readela-flash" });
    // The emphasis is temporary; the place itself stays.
    await page.waitForFunction(() => !document.querySelector("#p-inline").hasAttribute("data-readela-flash"), { timeout: 6000 });
    assert.deepEqual(await places(page), ["p-inline:exact"]);

    // A reader who scrolls on as soon as the place is there has taken over:
    // the conversation is not pulled back to it.
    await scrollTo("end");
    await page.evaluate(() => {
      const scroller = document.querySelector("#scroller");
      const end = scroller.scrollTop;
      let last = null;
      window.readelaLeft = false;
      const watch = setInterval(() => {
        const top = scroller.scrollTop;
        const resting = top !== end && top === last;
        last = top;
        if (!resting) return;
        clearInterval(watch);
        scroller.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 100 }));
        scroller.scrollTop = end;
        window.readelaLeft = true;
      }, 30);
    });
    await placeButton("return");
    await waitForNote("Return stopped. Your place is still saved.");
    assert.equal(await page.evaluate(() => window.readelaLeft), true);
    await sleep(900);
    assert.equal(await inView("p-inline"), false, "the reader stays where they scrolled to");
    assert.deepEqual(await places(page), ["p-inline:exact"]);

    if (input) {
      // With reduced motion the jump is immediate and nothing is animated.
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      await scrollTo("end");
      await placeButton("return");
      await waitForNote("You are back at your place.");
      const calm = await page.evaluate(() => getComputedStyle(document.querySelector("#p-inline")).animationName);
      assert.equal(await inView("p-inline"), true);
      assert.equal(calm, "none");
      await page.emulateMediaFeatures([]);
    }
  });

  await step("the same sentence in another response is never the place: Return goes to the response it was saved in, or nowhere", async () => {
    // The sentence is in two responses of this conversation and in the hidden one.
    await select("p-twin-again");
    await placeButton("save");
    await waitForPlace(page, "p-twin-again");
    await waitForNote(SAVED);
    await page.evaluate(() => getSelection().removeAllRanges());
    await scrollTo("start");
    await placeButton("return");
    await waitForNote("You are back at your place.");
    assert.deepEqual(await places(page), ["p-twin-again:exact"]);
    assert.equal(await inView("p-twin-again"), true);

    // The response it was saved in leaves the page. Its twin is still there,
    // word for word, and is not taken for it.
    await page.evaluate(() => {
      window.readelaTwin = document.querySelector('[data-turn-key="turn-twin"]');
      window.readelaTwinNext = window.readelaTwin.nextElementSibling;
      window.readelaTwin.remove();
    });
    await waitForNoPlace(page);
    await putAt("p-en", 80);
    const before = await scrollTop();
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.", 20000);
    assert.deepEqual(await places(page), [], "no other paragraph is marked");
    assert.equal(await scrollTop(), before, "the conversation is back where the reader was");
    assert.equal((await storedMarks()).items.length, 1, "a place that is not found is not deleted");
    assert.deepEqual(await buttons(), { save: "Move here", saveOff: false, returnOff: false, clearOff: false });

    // The response comes back (the site loaded it): so does the place.
    await page.evaluate(() => window.readelaTwinNext.before(window.readelaTwin));
    await waitForPlace(page, "p-twin-again");
  });

  await step("the place survives a reload and a re-render, and belongs to the conversation whichever route shows it", async () => {
    await page.reload({ waitUntil: "load" });
    await waitForPlace(page, "p-twin-again");
    await rerender("p-twin-again");
    await waitForPlace(page, "p-twin-again");

    // The same conversation inside a project. The address changes and the
    // document does not, as when the site shows a conversation it kept.
    await page.evaluate(() => history.pushState({}, "", "/g/g-p-0123456789abcdef-fixture-project/c/readela-fixture"));
    await sleep(1600);
    assert.deepEqual(await places(page), ["p-twin-again:exact"]);
    await loadPopup(popup, popupAddress);
    await waitForState("Move here");
    assert.equal((await buttons()).save, "Move here");
    await scrollTo("start");
    await placeButton("return");
    await waitForNote("You are back at your place.");
    assert.equal(await inView("p-twin-again"), true);

    // Another conversation has no place, though the page shows the same words.
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture-2"));
    await waitForNoPlace(page);
    await loadPopup(popup, popupAddress);
    await popup.waitForFunction(() => document.querySelector("#place-save-text").textContent === "Save my place", { polling: 200 });
    assert.deepEqual(await buttons(), { save: "Save my place", saveOff: false, returnOff: true, clearOff: true });
    // A page whose address names no conversation cannot hold one. Replies on it
    // (a temporary conversation, a shared one) are read like any other, and
    // the popup says so.
    await page.evaluate(() => history.pushState({}, "", "/"));
    await loadPopup(popup, popupAddress);
    await waitForPageNote("Working on this page");
    assert.deepEqual(await buttons(), { save: "Save my place", saveOff: true, returnOff: true, clearOff: true });
    // Without replies it is a new chat.
    const prose = "data-markdown-text-style";
    await page.evaluate((name) => {
      window.readelaReplies = [...document.querySelectorAll(`[${name}]`)];
      for (const reply of window.readelaReplies) reply.removeAttribute(name);
    }, prose);
    await loadPopup(popup, popupAddress);
    await waitForPageNote("Nothing to read here yet");
    assert.equal(await popup.$eval("#card", (element) => element.hidden), true, "a new chat is not a fault, and nothing is said about one");
    assert.deepEqual(await buttons(), { save: "Save my place", saveOff: true, returnOff: true, clearOff: true });

    await page.evaluate((name) => {
      for (const reply of window.readelaReplies) reply.setAttribute(name, "assistant-message");
      history.pushState({}, "", "/c/readela-fixture");
    }, prose);
    await waitForPlace(page, "p-twin-again");
    await loadPopup(popup, popupAddress);
    await waitForState("Move here");
    assert.equal((await storedMarks()).items.length, 1);
  });

  await step("a saved paragraph whose text changes is looked at again: approximate between unchanged neighbours, otherwise not found", async () => {
    // The text changes inside the element that carries the mark.
    await page.evaluate(() => {
      const paragraph = document.querySelector("#p-twin-again");
      window.readelaSaved = paragraph.textContent;
      paragraph.firstChild.data = "This sentence has been rewritten.";
    });
    await waitForPlace(page, "p-twin-again", "approximate");
    assert.match((await bar("p-twin-again")).image, /repeating-linear-gradient/, "an approximate place has a broken bar");
    await scrollTo("start");
    await placeButton("return");
    await waitForNote("You are near your place. That paragraph has changed.");
    assert.equal(await inView("p-twin-again"), true);

    // A neighbour changes too: nothing is left to trust.
    await page.evaluate(() => {
      const neighbour = document.querySelector("#p-twin-intro");
      window.readelaNeighbour = neighbour.textContent;
      neighbour.firstChild.data = "Something else stands here now.";
    });
    await waitForNoPlace(page);
    await scrollTo("start");
    const before = await scrollTop();
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.");
    await sleep(500);
    assert.deepEqual(await places(page), []);
    assert.equal(await scrollTop(), before, "the page did not jump anywhere");
    assert.equal((await storedMarks()).items.length, 1);

    // When the text is there again, so is the place.
    await page.evaluate(() => {
      document.querySelector("#p-twin-again").firstChild.data = window.readelaSaved;
      document.querySelector("#p-twin-intro").firstChild.data = window.readelaNeighbour;
    });
    await waitForPlace(page, "p-twin-again");
    await placeButton("return");
    await waitForNote("You are back at your place.");
  });

  await step("the place stays clear on Paper and Night, with reading text still at 10:1 on its tint", async () => {
    await page.evaluate(() => getSelection().selectAllChildren(document.querySelector("#p-punct")));
    await putAt("p-punct", 120);
    await placeButton("save");
    await waitForPlace(page, "p-punct");
    await page.evaluate(() => getSelection().removeAllRanges());
    for (const [theme, palette] of Object.entries(THEMES)) {
      await choose("theme", theme);
      await page.waitForFunction(
        (value) =>
          document.documentElement.getAttribute("data-readela-theme") === value &&
          document.querySelector("#md-fa").hasAttribute("data-readela-sheet"),
        {},
        theme,
      );
      const shown = await bar("p-punct");
      const text = await page.$eval("#p-punct", (element) => getComputedStyle(element).color);
      assert.ok(isColour(shown.colour, palette.mark), `${theme}: bar ${shown.colour}`);
      assert.ok(isColour(shown.tint, palette.markTint), `${theme}: tint ${shown.tint}`);
      assert.ok(contrast(rgb(text), rgb(shown.tint)) >= 10, `${theme}: saved text contrast`);
      assert.ok(contrast(rgb(shown.colour), hexRgb(palette.surface)) >= 3, `${theme}: bar against the surface`);
      await putAt("p-punct", 120);
      await page.screenshot({ path: path.join(results, `${name}-place-${theme}.png`) });
    }
    await choose("theme", "page");
    await page.waitForFunction(() => document.querySelector("[data-readela-sheet]") === null);
    await page.screenshot({ path: path.join(results, `${name}-place-original.png`) });
  });

  await step("turning Readela off hides the place and keeps it saved", async () => {
    await setPreference((p) => press(p, "#enabled"));
    await page.waitForFunction(() => document.querySelector("[data-readela-mark], [data-readela-dir]") === null);
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 });
    assert.equal((await storedMarks()).items.length, 1);
    await waitForPageNote("Off");
    assert.deepEqual(
      await popup.evaluate(() =>
        ["#settings", "#place-save", "#place-return", "#place-clear"].map((selector) => document.querySelector(selector).getClientRects().length === 0),
      ),
      [true, true, true, true],
    );
    await setPreference((p) => press(p, "#enabled"));
    await waitForPlace(page, "p-punct");
    await waitUntilShown(popup, "#place-return");
  });

  await step("with every aspect Original the place is the only thing on the page; Clear removes it and the work", async () => {
    await choose("direction", "page");
    await page.waitForFunction(() => document.querySelector("[data-readela-dir], [data-readela-top]") === null);
    assert.deepEqual(await places(page), ["p-punct:exact"]);
    assert.deepEqual(await footprint(page), { marked: 2, customProperties: 0 }, "the place, and the bookmark on its conversation's row");
    // The saved place is still kept current.
    await rerender("p-punct");
    await waitForPlace(page, "p-punct");
    // Also when the whole response arrives anew, which is marked by another
    // way where a reading aspect is on: here there is only the place to find.
    await page.evaluate(() => {
      const response = document.getElementById("p-punct").closest('[data-markdown-text-style="assistant-message"]');
      const fresh = response.cloneNode(true);
      for (const element of fresh.querySelectorAll("[data-readela-mark]")) element.removeAttribute("data-readela-mark");
      response.replaceWith(fresh);
    });
    await waitForPlace(page, "p-punct");
    assert.deepEqual(await footprint(page), { marked: 2, customProperties: 0 });

    await placeButton("clear");
    await waitForNote("Place removed.");
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 });
    assert.deepEqual((await storedMarks()).items, []);
    assert.deepEqual(await buttons(), { save: "Save my place", saveOff: false, returnOff: true, clearOff: true });
    // Nothing is left to keep current, so new content is not read at all.
    await page.evaluate(() => {
      const paragraph = document.createElement("p");
      paragraph.id = "p-idle";
      paragraph.textContent = "React در حالت اصلی";
      document.querySelector("#turn-other").append(paragraph);
    });
    await sleep(400);
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 });

    await choose("direction", "auto");
    await waitForMark(page, "#p-idle", "rtl");
    await page.setViewport({ width: 1100, height: 900 });
  });

  if (input) {
    await step("a save or a clear the browser refuses is reported as a failure, and nothing on the page says otherwise", async () => {
      // The extension's own storage is filled to its limit, so the next write fails.
      const filled = await popup.evaluate(async () => {
        const extension = globalThis.browser ?? globalThis.chrome;
        const quota = extension.storage.local.QUOTA_BYTES;
        if (!Number.isInteger(quota)) return false;
        const used = await extension.storage.local.getBytesInUse(null);
        await extension.storage.local.set({ "readela.test.filler": "x".repeat(quota - used - 64) });
        return true;
      });
      assert.equal(filled, true, "the storage limit could be reached");
      try {
        await select("p-en");
        await placeButton("save");
        await waitForNote("Could not confirm that your place was saved.");
        assert.equal(await popup.$eval("#place-note", (element) => element.dataset.kind), "warning");
        assert.deepEqual(await places(page), [], "no place is shown for a save that did not happen");
        assert.equal(await state(), "Save my place · none", "nor counted");
        assert.deepEqual(await page.evaluate(() => document.querySelectorAll("[data-readela-saved]").length), 0, "nor marked in the sidebar");
        assert.deepEqual((await storedMarks()).items, []);
        assert.deepEqual(await buttons(), { save: "Save my place", saveOff: false, returnOff: true, clearOff: true });
      } finally {
        await popup.evaluate(async () => {
          const extension = globalThis.browser ?? globalThis.chrome;
          await extension.storage.local.remove("readela.test.filler");
        });
      }
      // With room again the same save succeeds.
      await placeButton("save");
      await waitForPlace(page, "p-en");
      await waitForNote(SAVED);
      await placeButton("clear");
      await waitForNote("Place removed.");
      await page.evaluate(() => getSelection().removeAllRanges());
    });
  }

  await step("a saved conversation is marked in the site's sidebar from its link's address alone, and the mark follows what is stored", async () => {
    const rows = () => page.evaluate(() => [...document.querySelectorAll("[data-readela-saved]")].map((element) => element.id).sort());
    const rowsAre = (ids) =>
      page.waitForFunction(
        (wanted) => [...document.querySelectorAll("[data-readela-saved]")].map((element) => element.id).sort().join() === wanted,
        { timeout: 6000, polling: 100 },
        [...ids].sort().join(),
      );
    const geometry = () =>
      page.evaluate(() => {
        const box = (selector) => JSON.stringify(document.querySelector(selector).getBoundingClientRect());
        return { link: box("#row-this"), title: box("#row-this-title"), row: box("#row-this-frame") };
      });
    assert.deepEqual(await rows(), [], "nothing is saved, nothing is marked");
    const before = await geometry();

    await select("p-en");
    await placeButton("save");
    await waitForPlace(page, "p-en");
    await waitForNote(SAVED);
    await rowsAre(["row-this"]);
    await page.evaluate(() => getSelection().removeAllRanges());

    // The mark is one attribute on the link; the bookmark is drawn from it.
    const drawn = await page.evaluate(() => {
      const link = document.querySelector("#row-this");
      const mark = getComputedStyle(link, "::after");
      const row = document.querySelector("#row-this-frame").getBoundingClientRect();
      const under = document.elementFromPoint(row.left + 3, row.top + row.height / 2);
      return {
        attributes: link.getAttributeNames().filter((name) => name.startsWith("data-readela")),
        content: mark.content,
        position: mark.position,
        size: `${parseFloat(mark.width)}x${parseFloat(mark.height)}`,
        colour: mark.backgroundColor,
        shape: mark.clipPath.startsWith("polygon("),
        pointer: mark.pointerEvents,
        siteOwn: getComputedStyle(link, "::before").position,
        clickGoesTo: under?.id,
        at: { x: row.left + 3, y: row.top + row.height / 2 - 2 },
      };
    });
    assert.deepEqual(
      { ...drawn, at: null },
      {
        attributes: ["data-readela-saved"], content: '""', position: "absolute", size: "8x14", colour: drawn.colour,
        shape: true, pointer: "none", siteOwn: "absolute", clickGoesTo: "row-this", at: null,
      },
    );
    assert.ok(isColour(drawn.colour, PAGE_MARK.mark), drawn.colour);
    assert.ok(near(await pixelAt(page, drawn.at.x, drawn.at.y), hexRgb(PAGE_MARK.mark), 12), "the bookmark is painted at the start of the row");
    assert.deepEqual(await geometry(), before, "the row is laid out as the site made it");
    assert.doesNotMatch(JSON.stringify(await storedMarks()), /Hooks explained|project chat|Another chat|row-|\/c\//i, "no title, label or address is stored");
    await page.screenshot({ path: path.join(results, `${name}-sidebar-saved.png`), clip: { x: 0, y: 0, width: 230, height: 260 } });

    // Another conversation, listed in the sidebar under its project route.
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture-2"));
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · 1 conversation");
    await select("p-en");
    await placeButton("save");
    await waitForNote(SAVED);
    await rowsAre(["row-project", "row-this"]);
    assert.equal(await state(), "Move here · 2 conversations");
    await page.evaluate(() => getSelection().removeAllRanges());

    // A row that appears later, and a list the site renders again.
    await page.evaluate(() => {
      const list = document.querySelector("#rows");
      const late = list.firstElementChild.cloneNode(true);
      late.querySelector("a").id = "row-late";
      late.querySelector("a").removeAttribute("data-readela-saved");
      late.querySelector("[id$='-frame']")?.removeAttribute("id");
      late.querySelector("span").removeAttribute("id");
      list.append(late);
    });
    await rowsAre(["row-late", "row-project", "row-this"]);
    await page.evaluate(() => {
      const list = document.querySelector("#rows");
      const again = [...list.children].map((item) => {
        const copy = item.cloneNode(true);
        for (const marked of copy.querySelectorAll("[data-readela-saved]")) marked.removeAttribute("data-readela-saved");
        return copy;
      });
      list.replaceChildren(...again);
    });
    await rowsAre(["row-late", "row-project", "row-this"]);
    assert.ok(!(await rows()).includes("row-page"), "a link that is no conversation is never marked");

    // The place of this conversation is cleared somewhere else (another tab).
    await popup.evaluate(async () => {
      const extension = globalThis.browser ?? globalThis.chrome;
      const marks = (await extension.storage.local.get("readela.marks"))["readela.marks"];
      marks.items.pop();
      await extension.storage.local.set({ "readela.marks": marks });
    });
    await rowsAre(["row-late", "row-this"]);
    await waitForState("Save my place · 1 conversation");
    await waitForNoPlace(page);

    // Off hides every bookmark and keeps what is stored; on brings them back.
    await setPreference((p) => press(p, "#enabled"));
    await rowsAre([]);
    assert.equal((await storedMarks()).items.length, 1);
    await setPreference((p) => press(p, "#enabled"));
    await rowsAre(["row-late", "row-this"]);

    // Clear removes it.
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture"));
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    await placeButton("clear");
    await waitForNote("Place removed.");
    await rowsAre([]);
    assert.equal(await state(), "Save my place · none");
  });

  await step("a thousand conversations can have a place; at the limit a new one is refused, none is dropped, and the popup says so", async () => {
    const hex = (value) => value.toString(16).padStart(16, "0");
    await popup.evaluate(async () => {
      const extension = globalThis.browser ?? globalThis.chrome;
      const key = (value) => value.toString(16).padStart(16, "0");
      const items = Array.from({ length: 999 }, (_, index) => ({
        k: key(index + 1), m: key(0xabc), s: null, t: "p", f: key(0xdef), i: 0, b: null, a: null, n: null, p: 500,
      }));
      await extension.storage.local.set({ "readela.marks": { version: 2, items } });
    });
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · 999 conversations");

    // 999 saved: this conversation is the thousandth.
    await select("p-en");
    await placeButton("save");
    await waitForPlace(page, "p-en");
    await waitForNote(SAVED);
    assert.equal(await state(), "Move here · 1000 conversations");
    // At the limit a conversation that has a place can still move it.
    await select("p-en-quote");
    await placeButton("save");
    await waitForPlace(page, "p-en-quote");
    await waitForNote(SAVED);
    assert.equal(await state(), "Move here · 1000 conversations");
    assert.equal((await storedMarks()).items.length, 1000);

    // Another conversation is refused, and nothing is given up for it.
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture-3"));
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · 1000 conversations");
    const full = await storedMarks();
    await select("p-en");
    await placeButton("save");
    await waitForNote("All 1000 places are in use. Open a conversation that has one and remove it there first.");
    // Said under the bookmark's buttons, as a warning: a sign before the words, not a colour alone.
    assert.deepEqual(
      await popup.evaluate(() => {
        const note = document.querySelector("#place-note");
        const sign = getComputedStyle(note, "::before");
        const box = note.getBoundingClientRect();
        return {
          warning: note.dataset.kind === "warning",
          sign: sign.content !== "none" && parseFloat(sign.width) > 0,
          underButtons: box.top >= document.querySelector(".actions").getBoundingClientRect().bottom,
          settings: document.querySelector("#status").textContent,
        };
      }),
      { warning: true, sign: true, underButtons: true, settings: "" },
    );
    assert.deepEqual(await storedMarks(), full, "every place is as it was");
    assert.equal(full.items[0].k, hex(1), "the oldest place is still there");
    assert.deepEqual(await places(page), [], "nothing is shown for a place that was not saved");
    assert.equal(await page.$eval("#row-other", (element) => element.hasAttribute("data-readela-saved")), false);
    assert.equal(await state(), "Save my place · 1000 conversations");

    // Clearing one place makes room for one.
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture"));
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1000 conversations");
    await placeButton("clear");
    await waitForNote("Place removed.");
    assert.equal(await state(), "Save my place · 999 conversations");
    await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture-3"));
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · 999 conversations");
    await select("p-en");
    await placeButton("save");
    await waitForNote(SAVED);
    assert.equal(await state(), "Move here · 1000 conversations");
    assert.equal(await page.$eval("#row-other", (element) => element.hasAttribute("data-readela-saved")), true);

    await popup.evaluate(async () => {
      const extension = globalThis.browser ?? globalThis.chrome;
      await extension.storage.local.set({ "readela.marks": { version: 2, items: [] } });
    });
    await page.evaluate(() => {
      history.pushState({}, "", "/c/readela-fixture");
      getSelection().removeAllRanges();
    });
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · none");
    await waitForNoPlace(page);
  });

  // -------------------------------------------------------------------------
  // ChatGPT: replies that hold a draft the reader can edit in place, and
  // parts of a reply that Readela has never seen

  const drafts = await openFixture(browser, requests, DRAFTS_URL);
  const draftErrors = [];
  drafts.on("pageerror", (error) => draftErrors.push(String(error?.message ?? error)));
  const onDrafts = async (action) => {
    await front(popup);
    await action(popup);
    await front(drafts);
  };
  const chooseOnDrafts = (group, value) => onDrafts((p) => press(p, `input[name="${group}"][value="${value}"]`));
  // The tab in front, as the extension names it, and a request sent to tabs
  // from the extension's own page: all of them at the same moment.
  const tabInFront = async (target) => {
    await front(target);
    return popup.evaluate(async () => {
      const extension = globalThis.browser ?? globalThis.chrome;
      return (await extension.tabs.query({ active: true, currentWindow: true }))[0]?.id ?? null;
    });
  };
  const askTabs = (tabs, request) =>
    popup.evaluate(
      (ids, word) => {
        const extension = globalThis.browser ?? globalThis.chrome;
        // A tab that does not answer is said to be so, and holds up nothing.
        const late = (id) => new Promise((resolve) => setTimeout(() => resolve(`no answer from tab ${id}`), 15000));
        const ask = async (id) => (await extension.tabs.sendMessage(id, { readelaMark: word }))?.status ?? null;
        return Promise.all(ids.map((id) => Promise.race([ask(id), late(id)])));
      },
      tabs,
      request,
    );
  const draftFacts = () =>
    drafts.evaluate(() => {
      const element = (id) => document.getElementById(id);
      const marks = (node) => node.getAttributeNames().filter((name) => name.startsWith("data-readela"));
      const style = (id) => getComputedStyle(element(id));
      const look = (id) => `${style(id).color} / ${style(id).fontFamily} / ${style(id).fontSize} / ${style(id).zoom} / ${style(id).direction}`;
      return {
        sheets: ["w-reply", "m-reply"].map((id) => element(id).hasAttribute("data-readela-sheet")).join(),
        tops: ["w-before", "w-after", "m-before", "m-after"].map((id) => element(id).hasAttribute("data-readela-top")).join(),
        colours: ["w-before", "w-after", "m-before", "m-after"].map((id) => style(id).color),
        islands: ["w-slot", "m-slot", "m-card"].map((id) => element(id).getAttribute("data-readela-island") ?? "none"),
        units: ["w-slot", "m-slot", "m-card"].map((id) => element(id).getAttribute("data-readela-unit") ?? "none").join(),
        grounds: ["w-slot", "m-slot", "m-card"].map((id) => style(id).backgroundColor),
        // Nothing in a field the reader types in is ever marked, and nothing in a part that stays the site's.
        inFields: ["w-editable", "m-editable"].flatMap((id) => [element(id), ...element(id).querySelectorAll("*")]).flatMap(marks).length,
        inCard: [...element("m-card").querySelectorAll("*")].flatMap(marks).length,
        looks: Object.fromEntries(["w-h", "w-p", "w-li", "m-p", "m-card", "m-card-h", "m-card-p"].map((id) => [id, look(id)])),
        page: `${getComputedStyle(document.body).backgroundColor} / ${getComputedStyle(document.body).color}`,
        text: document.querySelector("#d-thread").textContent,
      };
    });

  // The step below stops the background component, and has to come before
  // the first step that looks into that component with the automation
  // protocol: a component being looked into is not started again by a
  // message, which is the protocol's doing and not the browser's.
  await step("two tabs that save, update and remove a bookmark at the same moment lose nothing: every change is made by the one writer, also after the browser has stopped it", async () => {
    const tabs = [await tabInFront(page), await tabInFront(drafts)];
    assert.ok(tabs.every((id) => Number.isInteger(id)) && tabs[0] !== tabs[1], `two tabs: ${tabs}`);
    await askTabs(tabs, "clear");
    assert.equal((await storedMarks())?.items?.length ?? 0, 0);
    for (let round = 0; round < 5; round += 1) {
      assert.deepEqual(await askTabs(tabs, "set"), ["saved", "saved"], `round ${round}: both saved`);
      assert.equal((await storedMarks()).items.length, 2, `round ${round}: both are stored`);
      // An update in one and a removal in the other, together.
      const [updated, removed] = await popup.evaluate(
        ([first, second]) => {
          const extension = globalThis.browser ?? globalThis.chrome;
          const late = (id) => new Promise((resolve) => setTimeout(() => resolve(`no answer from tab ${id}`), 15000));
          const ask = async (id, word) => (await extension.tabs.sendMessage(id, { readelaMark: word })).status;
          return Promise.all([Promise.race([ask(first, "set"), late(first)]), Promise.race([ask(second, "clear"), late(second)])]);
        },
        round % 2 ? tabs : [...tabs].reverse(),
      );
      assert.deepEqual([updated, removed], ["saved", "none"], `round ${round}`);
      assert.equal((await storedMarks()).items.length, 1, `round ${round}: the update was not lost to the removal`);
      assert.deepEqual((await askTabs(tabs, "clear")).sort(), ["none", "none"]);
      assert.equal((await storedMarks()).items.length, 0);
    }
    if (name !== "firefox") {
      // The browser lets the background component go when it is idle. One
      // that is stopped keeps nothing, and the next change starts it again.
      const client = await popup.createCDPSession();
      await client.send("ServiceWorker.enable");
      await client.send("ServiceWorker.stopAllWorkers");
      await client.detach();
      await sleep(300);
      assert.deepEqual(await askTabs(tabs, "set"), ["saved", "saved"], "after the component was stopped");
      assert.equal((await storedMarks()).items.length, 2);
      assert.deepEqual((await askTabs(tabs, "clear")).sort(), ["none", "none"]);
    }
    assert.equal((await storedMarks()).items.length, 0);
    await front(page);
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · none");
  });

  await step("the browser's own command bookmarks or updates exactly as the popup does; it has no key until the reader gives it one, and the page listens for none", async () => {
    // The command reaches the background component, which passes it to the
    // tab. A key the browser manages cannot be pressed through the automation
    // protocol, so the command is delivered where the browser delivers it.
    const give = async (tab, command = "bookmark") => {
      if (name !== "firefox") {
        // The browser lets an idle service worker go; it starts it again for
        // the command. Here it is started the way a page of the extension can.
        await popup.evaluate(async () => (await navigator.serviceWorker.ready).active.postMessage("wake"));
        const target = await browser.waitForTarget((candidate) => candidate.type() === "service_worker", { timeout: 10000 });
        const worker = await target.worker();
        await worker.evaluate(
          async (id, word) => {
            chrome.commands.onCommand.dispatch(word, await chrome.tabs.get(id));
          },
          tab,
          command,
        );
      } else {
        await popup.evaluate(
          async (id, word) => {
            const background = await browser.runtime.getBackgroundPage();
            await background.readelaOnCommand(word, { id });
          },
          tab,
          command,
        );
      }
    };
    const tab = await tabOf("ChatGPT");
    const blur = () =>
      page.evaluate(() => {
        document.activeElement?.blur();
        getSelection().removeAllRanges();
      });

    // What the package declares: three commands without a key, no permission
    // for them, and a background component of one file.
    const declared = await popup.evaluate(() => {
      const manifest = (globalThis.browser ?? globalThis.chrome).runtime.getManifest();
      return { commands: manifest.commands, permissions: manifest.permissions, background: manifest.background };
    });
    // A browser may hand the entries back in an order of its own.
    assert.deepEqual(
      Object.entries(declared.commands).map(([command, entry]) => `${command}: ${entry.description}`).sort(),
      ["bookmark-remove: Remove my place", "bookmark-return: Return to my place", "bookmark: Save my place in the conversation, or move it here"],
    );
    for (const command of Object.values(declared.commands)) assert.equal(command.suggested_key ?? null, null, "no key is suggested");
    // The browser holds all three, each without a key.
    const held = await popup.evaluate(async () =>
      (await (globalThis.browser ?? globalThis.chrome).commands.getAll())
        .filter((command) => command.name.startsWith("bookmark"))
        .map((command) => [command.name, command.shortcut ?? ""]),
    );
    assert.deepEqual(held.map(([command, keys]) => `${command}:${keys}`).sort(), ["bookmark-remove:", "bookmark-return:", "bookmark:"]);
    assert.deepEqual(declared.permissions, ["storage", "scripting"]);
    // A service worker in Chrome; in Firefox a script that is not kept running.
    if (name !== "firefox") assert.deepEqual(declared.background, { service_worker: "background.js" });
    else {
      assert.deepEqual(declared.background.scripts.map((script) => script.split("/").pop()), ["background.js"]);
      assert.equal(declared.background.service_worker ?? null, null);
      assert.notEqual(declared.background.persistent, true);
    }

    // The popup says what the browser holds, and opens the browser's own settings.
    const shortcutLine = () =>
      popup.evaluate(() => {
        // They are in Help, a view of its own.
        if (document.querySelector("#help-view").hidden) document.querySelector("#help-open").click();
        const at = (selector) => [...new Set([...document.querySelectorAll(selector)].map((cell) => Math.round(cell.getBoundingClientRect().left)))];
        const middle = (selector) => (document.querySelector(selector).getBoundingClientRect().top + document.querySelector(selector).getBoundingClientRect().bottom) / 2;
        return {
          shown: !document.querySelector("#shortcuts").hidden,
          heading: document.querySelector("#shortcuts-title").textContent,
          state: document.querySelector("#shortcut-state").textContent,
          action: document.querySelector("#shortcut-set").textContent,
          // The way to the browser's settings stands beside the name of the part.
          beside: Math.abs(middle("#shortcuts-title") - middle("#shortcut-set")) < 3,
          // Each assigned key is a pair: the action, and its key as the browser gives it.
          pairs: [...document.querySelectorAll("#shortcut-list dt")].map((action) => [action.textContent, action.nextElementSibling.textContent]),
          // Two columns: every action begins at one place, every key at another, further on.
          columns: at("#shortcut-list dt").length <= 1 && at("#shortcut-list dd").length <= 1 && (at("#shortcut-list dd")[0] ?? 1) > (at("#shortcut-list dt")[0] ?? 0),
          // The total is no part of it: it stands with what the bookmark says.
          total: document.querySelector("#shortcuts").contains(document.querySelector("#place-total")) ? "among the shortcuts" : "apart",
        };
      });
    const NO_KEYS = { shown: true, heading: "Shortcuts", state: "none set", action: "Set shortcuts", beside: true, pairs: [], columns: true, total: "apart" };
    await loadPopup(popup, popupAddress);
    await popup.waitForFunction(() => !document.querySelector("#shortcuts").hidden, { polling: 200 });
    assert.deepEqual(await shortcutLine(), NO_KEYS);
    if (name === "firefox") {
      // The browser assigns the key and refuses what it does not allow.
      const refused = await popup.evaluate(async () => {
        try {
          await browser.commands.update({ name: "bookmark", shortcut: "B" });
          return false;
        } catch {
          return true;
        }
      });
      assert.equal(refused, true, "a single letter is the browser's to refuse");
      await popup.evaluate(() => browser.commands.update({ name: "bookmark", shortcut: "Alt+Shift+9" }));
      await loadPopup(popup, popupAddress);
      await popup.waitForFunction(() => document.querySelectorAll("#shortcut-list dt").length === 1, { polling: 200 });
      assert.deepEqual(await shortcutLine(), { ...NO_KEYS, state: "", action: "Change shortcuts", pairs: [["Save or move", "Alt+Shift+9"]] });
      await popup.evaluate(() => browser.commands.update({ name: "bookmark-return", shortcut: "Alt+Shift+8" }));
      await loadPopup(popup, popupAddress);
      await popup.waitForFunction(() => document.querySelectorAll("#shortcut-list dt").length === 2, { polling: 200 });
      assert.deepEqual(await shortcutLine(), {
        ...NO_KEYS,
        state: "",
        action: "Change shortcuts",
        pairs: [["Save or move", "Alt+Shift+9"], ["Return", "Alt+Shift+8"]],
      });
      await popup.evaluate(() => browser.commands.update({ name: "bookmark-remove", shortcut: "Alt+Shift+7" }));
      await loadPopup(popup, popupAddress);
      await popup.waitForFunction(() => document.querySelectorAll("#shortcut-list dt").length === 3, { polling: 200 });
      assert.deepEqual(await shortcutLine(), {
        ...NO_KEYS,
        state: "",
        action: "Change shortcuts",
        pairs: [["Save or move", "Alt+Shift+9"], ["Return", "Alt+Shift+8"], ["Remove", "Alt+Shift+7"]],
      });
      await popup.evaluate(() => browser.commands.reset("bookmark-remove"));
      await popup.evaluate(() => browser.commands.reset("bookmark-return"));
      await popup.evaluate(() => browser.commands.reset("bookmark"));
      await loadPopup(popup, popupAddress);
      await popup.waitForFunction(() => document.querySelector("#shortcut-state").textContent !== "", { polling: 200 });
      assert.deepEqual(await shortcutLine(), NO_KEYS);
    }
    {
      // Edge answers Chrome's address with its own.
      const settings = { chrome: "chrome://extensions/shortcuts", edge: "edge://extensions/shortcuts", firefox: "about:addons" }[name];
      await front(popup);
      await press(popup, "#shortcut-set");
      // The browser's own page, in a tab of its own.
      let opened = null;
      for (let waited = 0; waited < 10000 && opened === null; waited += 250) {
        await sleep(250);
        opened = (await browser.pages()).find((entry) => entry.url().startsWith(settings)) ?? null;
      }
      assert.ok(opened !== null, `the browser's shortcut settings (${settings}) were opened`);
      await opened.close().catch(() => {});
      await front(popup);
      assert.equal(await popup.$eval("#shortcut-note", (element) => element.textContent), "", "nothing is said when the settings opened");
      await popup.$eval("#help-close", (element) => element.click());
    }

    await front(page);
    await page.setViewport({ width: 1100, height: 520 });

    // Without a selection: the same paragraph the popup's button takes, the
    // first that begins clearly below the bar.
    await blur();
    await putAt("p-punct", 34);
    await give(tab);
    await waitForPlace(page, "p-inline");
    assert.equal(await page.$eval("#p-inline", (element) => element.hasAttribute("data-readela-flash")), true, "the bookmarked paragraph says so itself");
    assert.equal((await storedMarks()).items.length, 1);
    assert.equal(await page.$eval("#row-this", (element) => element.hasAttribute("data-readela-saved")), true);
    await waitForState("Move here · 1 conversation");

    // With a selection: that paragraph; an update, so the total stays.
    await select("p-en");
    await give(tab);
    await waitForPlace(page, "p-en");
    assert.equal((await storedMarks()).items.length, 1);
    await waitForState("Move here · 1 conversation");

    // Return and Remove have commands of their own, which do what the
    // popup's buttons do: Return brings the bookmark into view and shows it,
    // Remove takes it away once the browser has; neither needs the popup.
    await page.waitForFunction(() => document.querySelector("[data-readela-flash]") === null, { timeout: 6000, polling: 100 });
    await blur();
    await scrollTo("end");
    assert.equal(await inView("p-en"), false);
    await give(tab, "bookmark-return");
    await page.waitForFunction(() => document.querySelector("#p-en").hasAttribute("data-readela-flash"), { timeout: 8000, polling: 100 });
    assert.equal(await inView("p-en"), true, "Return by command brought the bookmark into view");
    assert.equal((await storedMarks()).items.length, 1, "returning stores nothing");
    await give(tab, "bookmark-remove");
    await waitForNoPlace(page);
    assert.equal((await storedMarks()).items.length, 0);
    assert.equal(await page.$eval("#row-this", (element) => element.hasAttribute("data-readela-saved")), false);
    await waitForState("Save my place · none");
    // With nothing bookmarked, Return and Remove by command do nothing.
    const before = await scrollTop();
    await give(tab, "bookmark-return");
    await give(tab, "bookmark-remove");
    await sleep(400);
    assert.equal(await scrollTop(), before);
    assert.equal((await storedMarks()).items.length, 0);
    // A name the browser could not have sent does nothing either.
    await give(tab, "bookmark-everything");
    await sleep(200);
    assert.equal((await storedMarks()).items.length, 0);
    await select("p-en");
    await give(tab);
    await waitForPlace(page, "p-en");
    await waitForState("Move here · 1 conversation");
    const saved = JSON.stringify(await storedMarks());

    // The page listens for no key of its own: the combination an earlier
    // build took is the page's again, in the text and in every field.
    await page.evaluate(() => {
      window.readelaKeys = [];
      window.addEventListener("keydown", (event) => {
        if (event.code === "KeyS") window.readelaKeys.push(event.defaultPrevented);
      });
    });
    const chord = async () => {
      await page.keyboard.down("Alt");
      await page.keyboard.down("Shift");
      await page.keyboard.press("KeyS");
      await page.keyboard.up("Shift");
      await page.keyboard.up("Alt");
    };
    const typed = await page.$eval("#composer-textarea", (element) => element.value);
    await blur();
    await putAt("p-punct", 34);
    await chord();
    for (const field of ["#composer-textarea", "#composer-input", "#prompt-textarea"]) {
      await page.click(field);
      await chord();
    }
    await sleep(600);
    assert.equal(JSON.stringify(await storedMarks()), saved, "no key of the page's saves anything");
    assert.deepEqual(await page.evaluate(() => window.readelaKeys), [false, false, false, false]);
    assert.deepEqual(await places(page), ["p-en:exact"]);

    // The command is the reader's own key, wherever the keyboard is: it
    // bookmarks what is in view and leaves the field as it was.
    await page.click("#composer-textarea");
    await putAt("p-punct", 56);
    await give(tab);
    await waitForPlace(page, "p-punct");
    assert.equal(await page.$eval("#composer-textarea", (element) => element.value), typed, "nothing was typed into the field by it");
    assert.equal((await storedMarks()).items.length, 1);

    if (input) {
      // With reduced motion the confirmation does not move.
      await page.waitForFunction(() => document.querySelector("[data-readela-flash]") === null, { timeout: 6000, polling: 100 });
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      await blur();
      await select("p-en");
      await give(tab);
      await waitForPlace(page, "p-en");
      const calm = await page.$eval("#p-en", (element) => ({
        flash: element.hasAttribute("data-readela-flash"),
        animation: getComputedStyle(element).animationName,
      }));
      assert.deepEqual(calm, { flash: true, animation: "none" });
      await page.emulateMediaFeatures([]);

      // A save the browser refuses says nothing on the page. Nothing is stored
      // beforehand, so the write cannot fit.
      await page.waitForFunction(() => document.querySelector("[data-readela-flash]") === null, { timeout: 6000, polling: 100 });
      await loadPopup(popup, popupAddress);
      await placeButton("clear");
      await waitForNote("Place removed.");
      await popup.evaluate(async () => {
        const extension = globalThis.browser ?? globalThis.chrome;
        const used = await extension.storage.local.getBytesInUse(null);
        await extension.storage.local.set({ "readela.test.filler": "x".repeat(extension.storage.local.QUOTA_BYTES - used - 64) });
      });
      try {
        await front(page);
        await select("p-en-quote");
        await give(tab);
        await sleep(700);
        assert.deepEqual((await storedMarks()).items, []);
        assert.deepEqual(await places(page), [], "no place is shown for a save that did not happen");
        assert.equal(await page.evaluate(() => document.querySelector("[data-readela-flash]")), null, "and no confirmation");
        assert.equal(await page.evaluate(() => document.querySelectorAll("[data-readela-saved]").length), 0);
      } finally {
        await popup.evaluate(async () => {
          const extension = globalThis.browser ?? globalThis.chrome;
          await extension.storage.local.remove("readela.test.filler");
        });
      }
      // With room again the same command saves.
      await front(page);
      await give(tab);
      await waitForPlace(page, "p-en-quote");
    }

    // Off: the command does nothing.
    const stored = JSON.stringify(await storedMarks());
    await setPreference((p) => press(p, "#enabled"));
    await page.waitForFunction(() => document.querySelector("[data-readela-mark], [data-readela-dir]") === null);
    await blur();
    await select("p-twin");
    await give(tab);
    await sleep(600);
    assert.equal(JSON.stringify(await storedMarks()), stored);
    assert.deepEqual(await footprint(page), { marked: 0, customProperties: 0 });
    await setPreference((p) => press(p, "#enabled"));
    await page.waitForFunction(() => document.querySelector("[data-readela-mark]") !== null, { polling: 100 });

    // A tab that is no supported page has no one to answer: nothing happens.
    const popupTab = await popup.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).tabs.getCurrent())?.id ?? null);
    if (popupTab !== null) await give(popupTab);
    await sleep(300);
    assert.equal(JSON.stringify(await storedMarks()), stored);

    await blur();
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    await placeButton("clear");
    await waitForNote("Place removed.");
    await page.setViewport({ width: 1100, height: 900 });
  });

  // -------------------------------------------------------------------------
  // A long ChatGPT conversation: laid out from its end, opened on its last
  // turns, earlier turns loaded when its beginning is shown, and only the
  // turns near the viewport in the document.

  const LT = "#lt-scroller";
  const loadedFrom = () => page.evaluate(() => window.readelaLoadedFrom());
  // Bring a turn into the document the way a reader would: by scrolling to it.
  const showTurn = async (index) => {
    await page.evaluate(async (wanted) => {
      const scroller = document.querySelector("#lt-scroller");
      const until = Date.now() + 20000;
      while (window.readelaLoadedFrom() > wanted && Date.now() < until) {
        scroller.scrollTop = -(scroller.scrollHeight - scroller.clientHeight);
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    }, index);
    await scrollTo((index - (await loadedFrom())) * 700 + 100, page, LT);
    await page.waitForFunction((wanted) => document.querySelector(`#lt-same-${wanted}`) !== null, { polling: 100 }, index);
  };
  const openLong = async () => {
    await page.goto(CHATGPT_LONG_URL, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
    await loadPopup(popup, popupAddress);
  };

  await begin("long-search");
  await step("ChatGPT, long conversation: a place far above is found from the end, where the site first has to load what came before", async () => {
    await openLong();
    await waitForState("Save my place · none");
    // It opens at its end, on its last five turns; a positive scrollTop does nothing here.
    assert.deepEqual(
      await page.$eval(LT, (element) => {
        const facts = [window.readelaLoadedFrom(), element.scrollTop];
        element.scrollTop = 4000;
        facts.push(element.scrollTop);
        return facts;
      }),
      [35, 0, 0],
    );

    // The reader goes back to turn 7 and saves its closing line; the same
    // sentence ends every reply.
    await showTurn(6);
    await select("lt-same-6");
    await placeButton("save");
    await waitForPlace(page, "lt-same-6");
    await waitForNote(SAVED);
    await page.evaluate(() => getSelection().removeAllRanges());
    assert.equal(await page.$eval("#lt-row-this", (element) => element.hasAttribute("data-readela-saved")), true);

    // A fresh visit, not a reload (a browser can put a reloaded page back where
    // it was scrolled to): the conversation is at its end again, and the place
    // is in a turn that is not loaded.
    await page.goto("about:blank");
    await page.goto(CHATGPT_LONG_URL, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
    assert.equal(await loadedFrom(), 35);
    assert.deepEqual(await places(page), []);
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    const began = Date.now();
    await placeButton("return");
    await waitForNote("You are back at your place.", 40000);
    report.longReturnMs = Date.now() - began;
    assert.deepEqual(await places(page), ["lt-same-6:exact"], "the same sentence in thirty other replies is not marked");
    assert.equal(await inView("lt-same-6", page, LT), true, "the place is clearly in view below the bar");
    assert.ok((await loadedFrom()) <= 6, "the earlier turns were loaded on the way");
  });

  await step("ChatGPT, long conversation: a place far below is found from above; what cannot be loaded is not found, safely; the reader can stop the search; a search ends at its limit of time", async () => {
    // A recent place, then far up the conversation.
    await scrollTo("end", page, LT);
    await page.waitForFunction(() => document.querySelector("#lt-same-38") !== null, { polling: 100 });
    await select("lt-same-38");
    await placeButton("save");
    await waitForPlace(page, "lt-same-38");
    await waitForNote(SAVED);
    await page.evaluate(() => getSelection().removeAllRanges());
    await showTurn(8);
    await page.waitForFunction(() => !window.readelaTurns().includes(38), { polling: 100 });
    await waitForNoPlace(page);
    await placeButton("return");
    await waitForNote("You are back at your place.", 40000);
    assert.deepEqual(await places(page), ["lt-same-38:exact"]);
    assert.equal(await inView("lt-same-38", page, LT), true);

    // An old place again, and a site that does not load the earlier turns.
    await showTurn(6);
    await select("lt-same-6");
    await placeButton("save");
    await waitForPlace(page, "lt-same-6");
    await waitForNote(SAVED);
    await page.goto("about:blank");
    await page.goto(CHATGPT_LONG_URL, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
    await page.evaluate(() => {
      window.readelaNeverLoad = true;
    });
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.", 40000);
    assert.deepEqual(await places(page), [], "no other reply is marked");
    assert.equal(await scrollTop(page, LT), 0, "the conversation is back at its end, where the reader was");
    assert.equal((await storedMarks()).items.length, 1);
    assert.equal(await state(), "Move here · 1 conversation");

    // The reader takes over while the search is under way.
    await placeButton("return");
    await waitForNote("Looking for your place");
    await page.mouse.move(700, 300);
    await page.mouse.wheel({ deltaY: -200 });
    await waitForNote("Return stopped. Your place is still saved.", 20000);
    const where = await scrollTop(page, LT);
    await sleep(900);
    assert.equal(await scrollTop(page, LT), where, "nothing moves the conversation after the reader took over");
    assert.equal((await storedMarks()).items.length, 1);

    // A site that loads its earlier part too slowly for one search: the
    // search ends at its limit of time, having moved nothing for good. What
    // the site loaded meanwhile stays, so the next Return gets there.
    await page.goto("about:blank");
    await page.goto(CHATGPT_LONG_URL, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
    await page.evaluate(() => {
      window.readelaLoadBatch = 1;
      window.readelaLoadDelay = 900;
    });
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    const limitBegan = Date.now();
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.", 45000);
    report.longLimitMs = Date.now() - limitBegan;
    assert.ok(report.longLimitMs >= 29000 && report.longLimitMs < 36000, `the search ended after ${report.longLimitMs} ms`);
    assert.deepEqual(await places(page), [], "no other reply is marked");
    assert.equal(await scrollTop(page, LT), 0, "the conversation is back at its end, where the reader was");
    assert.equal((await storedMarks()).items.length, 1);
    const reached = await page.evaluate(() => window.readelaLoadedFrom());
    assert.ok(reached < 30 && reached > 6, `the site loaded back to turn ${reached}, short of the place`);
    await sleep(900);
    assert.equal(await scrollTop(page, LT), 0, "and nothing moves it afterwards");
    await page.evaluate(() => {
      window.readelaLoadBatch = undefined;
      window.readelaLoadDelay = 100;
    });
    await placeButton("return");
    await waitForNote("You are back at your place.", 40000);
    assert.deepEqual(await places(page), ["lt-same-6:exact"]);
    assert.equal(await inView("lt-same-6", page, LT), true);
  });

  await step("ChatGPT, long conversation: a place the site moves again after the jump is put back, and Return says it is there only when it stays; one that will not stay is not reported", async () => {
    // The place is in the document, two turns above what is in view. A moment
    // after the scrolling has stopped the site lays the conversation out
    // again, and the view ends up most of a screen from where Return put it.
    const away = async () => {
      await showTurn(8);
      await page.waitForFunction(() => document.querySelector("#lt-same-6") !== null, { polling: 100 });
      assert.equal(await inView("lt-same-6", page, LT), false);
    };
    await away();
    await page.evaluate(() => {
      window.readelaShifts = 0;
      window.readelaSettleShift = 1100;
      window.readelaSettleDelay = 250;
      // Where the place is, as the reader would see it, every few moments.
      window.readelaTops = [];
      window.readelaWatch = setInterval(() => {
        const place = document.querySelector("#lt-same-6");
        if (place) window.readelaTops.push(Math.round(place.getBoundingClientRect().top));
      }, 40);
    });
    await placeButton("return");
    await waitForNote("You are back at your place.", 20000);
    assert.equal(await page.evaluate(() => window.readelaShifts), 1, "the site did move the conversation after the jump");
    const seen = await page.evaluate(() => {
      clearInterval(window.readelaWatch);
      return { lowest: Math.max(...window.readelaTops), height: innerHeight };
    });
    assert.ok(seen.lowest > seen.height, `the place was carried out of view on the way (to ${seen.lowest} of ${seen.height})`);
    assert.deepEqual(await places(page), ["lt-same-6:exact"]);
    assert.equal(await inView("lt-same-6", page, LT), true, "the place is in view when Return says so");
    await sleep(1000);
    assert.equal(await inView("lt-same-6", page, LT), true, "and it is still there a second later");
    assert.equal(await page.evaluate(() => window.readelaShifts), 1);

    // A site that moves the conversation after every stop: the place never
    // stays, so it is never reported as reached. It stays saved.
    await away();
    await page.evaluate(() => {
      window.readelaShifts = 0;
      window.readelaSettleShift = 1100;
      window.readelaSettleAlways = true;
    });
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.", 30000);
    assert.ok((await page.evaluate(() => window.readelaShifts)) >= 2, "the place was put back, and moved again");
    assert.equal((await storedMarks()).items.length, 1);
    await page.evaluate(() => {
      window.readelaSettleShift = 0;
      window.readelaSettleAlways = false;
    });

    await placeButton("clear");
    await waitForNote("Place removed.");
    await page.goto(FIXTURE_URL, { waitUntil: "load" });
    await waitForMark(page, "#p-en-start", "rtl");
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · none");
  });

  await begin("long-reopened");
  await step("ChatGPT, long conversation opened at its end: earlier turns that load unevenly are waited for and the place reached; a load that comes too late, and a look-alike of a turn that is gone, end in not found with the conversation where it was", async () => {
    // The reader saves the closing line of turn 7; the same sentence ends every reply.
    await openLong();
    await waitForState("Save my place · none");
    await showTurn(6);
    await select("lt-same-6");
    await placeButton("save");
    await waitForPlace(page, "lt-same-6");
    await waitForNote(SAVED);
    await page.evaluate(() => getSelection().removeAllRanges());

    // Later the conversation is opened again: at its end, on its last five
    // turns, the place thirty turns above what is loaded.
    const reopen = async (prepare, value) => {
      await page.goto("about:blank");
      await page.goto(CHATGPT_LONG_URL, { waitUntil: "load" });
      await page.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
      assert.deepEqual([await loadedFrom(), await scrollTop(page, LT), await places(page)], [35, 0, []]);
      await page.evaluate(prepare, value);
      await loadPopup(popup, popupAddress);
      await waitForState("Move here · 1 conversation");
    };
    const untouched = async (what) => {
      assert.deepEqual(await places(page), [], `${what}: no reply is marked`);
      assert.equal(await page.evaluate(() => document.querySelector("[data-readela-flash]")), null, `${what}: nothing is pointed at`);
      assert.equal(await scrollTop(page, LT), 0, `${what}: the conversation is at its end, where the reader was`);
      assert.equal((await storedMarks()).items.length, 1, `${what}: the bookmark is kept`);
      assert.equal(await state(), "Move here · 1 conversation");
    };

    // 1. Six loads are needed, and they come unevenly, two of them slowly.
    await reopen((delays) => {
      window.readelaLoadDelays = delays;
    }, [150, 1400, 300, 2000, 200, 900]);
    await placeButton("return");
    await waitForNote("You are back at your place.", 40000);
    assert.deepEqual(await places(page), ["lt-same-6:exact"], "the same sentence in the other replies is not marked");
    assert.equal(await inView("lt-same-6", page, LT), true, "the place is clearly in view below the bar");
    assert.ok((await page.evaluate(() => window.readelaLoads)) >= 6, "every load on the way was waited for");
    await sleep(800);
    assert.equal(await inView("lt-same-6", page, LT), true, "and it is still there a moment later");

    // 2. The second load takes longer than a search waits for one. Return
    // says the place was not found and puts the conversation back; when the
    // load does come, nothing moves. What it brought stays, and the next
    // Return goes on from there.
    await reopen((delays) => {
      window.readelaLoadDelays = delays;
    }, [200, 5000]);
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.", 40000);
    await untouched("a load that has not come");
    assert.equal(await page.evaluate(() => window.readelaLoads), 1, "the slow load was still under way when the search ended");
    await page.waitForFunction(() => window.readelaLoads === 2, { polling: 100, timeout: 10000 });
    await sleep(700);
    await untouched("after the load came");
    await placeButton("return");
    await waitForNote("You are back at your place.", 40000);
    assert.deepEqual(await places(page), ["lt-same-6:exact"]);
    assert.equal(await inView("lt-same-6", page, LT), true);

    // 3. The turn the place was saved in is gone: the site shows the same
    // words under another key. Everything is loaded and looked at, down to
    // the first turn, and the look-alike is not taken for the place.
    await reopen((turn) => {
      window.readelaAgain = turn;
      window.readelaLoadDelay = 60;
    }, 6);
    await placeButton("return");
    await waitForNote("Your place was not found. It is still saved.", 45000);
    await untouched("a look-alike");
    assert.equal(await loadedFrom(), 0, "the whole conversation was loaded on the way");
    await showTurn(6);
    assert.equal(await page.$eval("#lt-same-6", (element) => element.closest("[data-turn-key]").getAttribute("data-turn-key")), "lt-turn-6-again");
    assert.deepEqual(await places(page), [], "the look-alike is in the document and is not marked");

    await page.evaluate(() => {
      window.readelaAgain = undefined;
    });
    await page.goto("about:blank");
    await page.goto(CHATGPT_LONG_URL, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
    await loadPopup(popup, popupAddress);
    await waitForState("Move here · 1 conversation");
    await placeButton("clear");
    await waitForNote("Place removed.");
    await page.goto(FIXTURE_URL, { waitUntil: "load" });
    await waitForMark(page, "#p-en-start", "rtl");
    await loadPopup(popup, popupAddress);
    await waitForState("Save my place · none");
  });

  // Where real input cannot reach the extension page, these two checks run on
  // the stand-in rendering of the same popup files.
  const ui = input ? popup : await openStandInPopup(browser, name);
  report.popupInputEvidence = input
    ? "installed popup, real pointer and key input"
    : "installed popup operated through its DOM; keyboard and contrast checked on a stand-in rendering of the same files";

  await begin("popup");
  await step("a new reader is asked to pick a look; one tap sets it, on the page and for good, and the direction stays as it was", async () => {
    await popup.evaluate(() => (globalThis.browser ?? globalThis.chrome).storage.local.remove("readela.preferences"));
    await front(popup);
    await loadPopup(popup, popupAddress, { adjust: false });
    await popup.waitForFunction(() => document.querySelector("#state-note").textContent === "Working on this page", { polling: 200 });
    const facts = () =>
      popup.evaluate(() => {
        const shown = (selector) => document.querySelector(selector).getClientRects().length > 0;
        return {
          asks: shown("#first-title"),
          pressed: [...document.querySelectorAll("[data-look]")].filter((button) => button.getAttribute("aria-pressed") === "true").map((button) => button.dataset.look),
          settings: shown("#rows"),
          place: shown("#place"),
          mix: shown("#mix"),
          undo: shown("#undo"),
        };
      });
    assert.deepEqual(await facts(), { asks: true, pressed: ["original"], settings: false, place: false, mix: false, undo: false });
    await press(popup, '[data-look="paper"]');
    await popup.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "paper", { polling: 100 });
    assert.deepEqual((await facts()).pressed, ["paper"]);
    await front(page);
    await page.waitForFunction(() => {
      const { dataset } = document.documentElement;
      return dataset.readelaTheme === "paper" && dataset.readelaFont === "sans" && dataset.readelaSize === "110" && dataset.readelaSpacing === "1.75";
    });
    await front(popup);

    // Opened again there is nothing to ask, and the look is on.
    await loadPopup(popup, popupAddress, { adjust: false });
    await waitUntilShown(popup, "#place-save");
    assert.deepEqual(await facts(), { asks: false, pressed: ["paper"], settings: false, place: true, mix: false, undo: false });

    // A setting of the reader's own makes it a mix; a look that replaces the
    // mix can be undone, and says nothing about the direction.
    await popup.$eval("#adjust", (element) => element.click());
    const mine = { direction: "rtl", theme: "paper", font: "sans", size: "125", spacing: "1.75", width: "narrow", enabled: true };
    for (const group of ["direction", "size", "width"]) await press(popup, `input[name="${group}"][value="${mine[group]}"]`);
    assert.deepEqual(await picked(popup), mine);
    assert.deepEqual(await facts(), { asks: false, pressed: [], settings: true, place: true, mix: true, undo: false });
    await press(popup, '[data-look="comfort"]');
    assert.deepEqual(await picked(popup), { ...mine, theme: "page", size: "110", width: "page" });
    assert.equal((await facts()).undo, true);
    await press(popup, "#undo");
    assert.deepEqual(await picked(popup), mine);
    assert.equal((await facts()).undo, false);

    await press(popup, '[data-look="original"]');
    await press(popup, 'input[name="direction"][value="auto"]');
    await loadPopup(popup, popupAddress);
    assert.deepEqual(await picked(popup), { direction: "auto", theme: "page", font: "page", size: "page", spacing: "page", width: "page", enabled: true });
    await front(page);
  });

  await step("where there is nothing Readela can read, the popup says so once the page has loaded, and what helps", async () => {
    const card = () =>
      popup.evaluate(() => {
        const shown = (selector) => document.querySelector(selector).getClientRects().length > 0;
        return {
          title: document.querySelector("#card-title").textContent,
          note: document.querySelector("#state-note").textContent,
          warning: shown("#card-sign"),
          reload: shown("#reload"),
          sites: shown("[data-opens]"),
          report: shown("#card-report"),
          place: shown("#place"),
        };
      });
    // A tab that has no Readela in it: here, the popup's own.
    const own = await popup.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).tabs.getCurrent()).id);
    await loadPopup(popup, `${popupUrl}?tab=${own}`);
    await waitUntilShown(popup, "#card");
    assert.deepEqual(await card(), { title: "Open a conversation to start", note: "Nothing to read here yet", warning: false, reload: true, sites: true, report: false, place: false });

    // A conversation whose replies are not recognised any more.
    await page.evaluate(() => {
      for (const reply of document.querySelectorAll("[data-markdown-text-style]")) reply.removeAttribute("data-markdown-text-style");
    });
    await sleep(300);
    await loadPopup(popup, popupAddress);
    await waitUntilShown(popup, "#card");
    assert.deepEqual(await card(), { title: "No replies found on this page", note: "Only partly working on this page", warning: true, reload: true, sites: false, report: true, place: false });
    await page.evaluate(() => {
      for (const block of document.querySelectorAll("#main [data-readela-top]")) block.remove();
    });
    await sleep(300);
    await front(popup);
    await loadPopup(popup, popupAddress);
    await waitUntilShown(popup, "#card");
    assert.equal((await card()).note, "Not working on this page");
    await popup.screenshot({ path: path.join(results, `${name}-popup-no-replies.png`) });

    // The button reloads the tab, and the popup follows what comes of it.
    await press(popup, "#reload");
    await waitForPageNote("Working on this page");
    await waitUntilShown(popup, "#place-save");
    assert.equal(await popup.$eval("#card", (element) => element.hidden), true);
    await front(page);
    await waitForMark(page, "#p-en-start", "rtl");
  });

  await step("the popup is fully operable from the keyboard with a visible focus indicator", async () => {
    await front(ui);
    await ui.setViewport({ width: 360, height: 640 });
    if (input) await loadPopup(popup, popupAddress);
    await waitUntilShown(ui, "#place-save");
    await ui.evaluate(() => {
      document.activeElement?.blur();
      getSelection().setPosition(document.body, 0);
    });
    const visited = [];
    const focused = () =>
      ui.evaluate(() => {
        const element = document.activeElement;
        const style = getComputedStyle(element);
        return { id: element.id || element.name || element.dataset.look || element.dataset.site, outline: `${style.outlineStyle} ${parseFloat(style.outlineWidth)}` };
      });
    // In the order they stand: Help, the switch, the sites, the looks, the settings, the
    // place. What is not shown is not reached.
    const order = ["help-open", "enabled", "chatgpt", "claude", "gemini", "original", "comfort", "paper", "night", "adjust", "theme", "direction", "font", "size", "spacing", "width", "place-save"];
    for (const expected of order) {
      await ui.keyboard.press("Tab");
      visited.push(await focused());
      assert.equal(visited.at(-1).id, expected);
    }
    for (const entry of visited) assert.equal(entry.outline, "solid 3", entry.id);
    // Focus is not trapped: it moves back as well as forward.
    await ui.keyboard.down("Shift");
    await ui.keyboard.press("Tab");
    await ui.keyboard.up("Shift");
    assert.equal((await focused()).id, order.at(-2));

    // Operate every kind of control without the mouse.
    const says = (text) => ui.waitForFunction((t) => document.querySelector("#state-note").textContent === t, { timeout: 12000 }, text);
    await ui.focus("#enabled");
    await ui.keyboard.press(" ");
    await says("Off");
    await ui.keyboard.press(" ");
    await says("Working on this page");
    await ui.focus('input[name="direction"]:checked');
    await ui.keyboard.press("ArrowDown");
    await ui.waitForFunction(() => document.querySelector('input[name="direction"]:checked').value === "rtl");
    await ui.keyboard.press("ArrowUp");
    await ui.waitForFunction(() => document.querySelector('input[name="direction"]:checked').value === "auto");
    await ui.focus('[data-look="comfort"]');
    await ui.keyboard.press("Enter");
    await ui.waitForFunction(() => document.querySelector('input[name="font"]:checked').value === "sans");
    await ui.focus('[data-look="original"]');
    await ui.keyboard.press("Enter");
    await ui.waitForFunction(() => document.querySelector('input[name="font"]:checked').value === "page");
    // Help takes the keyboard with it, and gives it back.
    await ui.focus("#help-open");
    await ui.keyboard.press("Enter");
    assert.deepEqual(await focused(), { id: "help-close", outline: "solid 3" });
    await ui.keyboard.press("Enter");
    assert.equal((await focused()).id, "help-open");
    await front(page);
    await waitForMark(page, "#p-en-start", "rtl");
  });

  // -------------------------------------------------------------------------
  // ChatGPT: a reply made of the site's own components (cards, a grid of
  // figures, charts that are images, a poll), under the site's own theme

  const parts = await openFixture(browser, requests, COMPONENTS_URL);
  const onParts = async (action) => {
    await front(popup);
    await action(popup);
    await front(parts);
  };
  const chooseOnParts = (group, value) => onParts((p) => press(p, `input[name="${group}"][value="${value}"]`));
  const UNITS = ["k-stats", "k-chart", "k-flow", "k-poll", "k-checks", "k-divider"];
  // Where the first character of an element's text is painted, and where its last is.
  const textEdges = (ids) =>
    parts.evaluate(
      (list) =>
        Object.fromEntries(
          list.map((id) => {
            const range = document.createRange();
            range.selectNodeContents(document.getElementById(id));
            const box = range.getBoundingClientRect();
            return [id, [Math.round(box.left), Math.round(box.right)]];
          }),
        ),
      ids,
    );
  // Every element of the reply that shows text of its own, with the contrast
  // of that text against what is painted behind it.
  const readability = () =>
    parts.evaluate(() => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const painted = (colour) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = "#000";
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data];
      };
      const luminance = ([red, green, blue]) => {
        const channel = (value) => {
          const c = value / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
      };
      const ratio = (a, b) => {
        const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (lighter + 0.05) / (darker + 0.05);
      };
      // What is painted behind an element: backgrounds from the page up to it, one over the other.
      const behind = (element) => {
        const chain = [];
        for (let node = element; node; node = node.parentElement) chain.unshift(node);
        let ground = [255, 255, 255];
        for (const node of chain) {
          const [red, green, blue, alpha] = painted(getComputedStyle(node).backgroundColor);
          const a = alpha / 255;
          ground = [red * a + ground[0] * (1 - a), green * a + ground[1] * (1 - a), blue * a + ground[2] * (1 - a)];
        }
        return ground;
      };
      const found = [];
      const walker = document.createTreeWalker(document.querySelector("#k-reply"), NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walker.nextNode()) {
        const element = walker.currentNode.parentElement;
        if (walker.currentNode.data.trim() === "" || seen.has(element) || element.getClientRects().length === 0) continue;
        seen.add(element);
        const colour = painted(getComputedStyle(element).color).slice(0, 3);
        const ground = behind(element);
        found.push({
          id: element.id || `${element.localName} in #${element.closest("[id]").id}`,
          colour: colour.join(","),
          ground: ground.map(Math.round).join(","),
          ratio: Math.round(ratio(colour, ground) * 100) / 100,
        });
      }
      return found;
    });
  // What the site itself decides about a unit: recorded under Original and
  // compared under a reading theme.
  const siteFacts = () =>
    parts.evaluate((units) => {
      const style = (id, pseudo) => getComputedStyle(document.getElementById(id), pseudo);
      const facts = {};
      for (const id of ["k-stat-1", "k-stat-1-label", "k-stats-note", "k-stats-badge", "k-chart-title", "k-poll-question", "k-option-1", "k-option-2", "k-send", "k-check-1"]) {
        facts[id] = `${style(id).color} / ${style(id).backgroundColor} / ${style(id).fontFamily} / ${style(id).fontSize} / ${style(id).direction} / ${style(id).textAlign}`;
      }
      facts.borders = units.map((id) => style(id).borderTopColor).join(" | ");
      facts.ring = style("k-option-2-ring").boxShadow;
      facts.ringFill = style("k-option-2-ring").backgroundImage;
      facts.send = style("k-send").backgroundColor;
      return facts;
    }, UNITS);

  await begin("components", parts);
  await step("ChatGPT components: text is read as text; every other part of the reply is a unit of the site's, and nothing inside one is marked", async () => {
    await waitForMark(parts, "#k-p-fa", "rtl");
    const marks = await parts.evaluate((units) => {
      const direction = (id) => document.getElementById(id).getAttribute("data-readela-dir");
      const inside = (selector) => units.reduce((count, id) => count + document.getElementById(id).querySelectorAll(selector).length, 0);
      const marked = (element) => element.getAttributeNames().filter((name) => name.startsWith("data-readela"));
      return {
        // Text components, whatever element the site uses for them.
        title: direction("k-title"),
        persian: direction("k-p-fa"),
        english: direction("k-p-en"),
        // A figure with its unit is a number: it follows what is around it.
        figure: direction("k-p-figure"),
        list: direction("k-list"),
        item: direction("k-li-1"),
        table: direction("k-table"),
        quote: direction("k-quote"),
        caption: direction("k-caption"),
        // The parts the site lays out itself are units, marked once, on the outermost.
        units: units.map((id) => document.getElementById(id).hasAttribute("data-readela-unit")).join(),
        nested: inside("[data-readela-unit]"),
        insideUnits: inside("[data-readela-dir], [data-readela-top], [data-readela-ltr], [data-readela-align]"),
        // What is set in a line of text belongs to the sentence.
        inline: ["k-chip", "k-trigger", "k-code", "k-icon", "k-strong"].map((id) => marked(document.getElementById(id)).join("+")).join(),
        // Nothing in a form is ever written to.
        form: [document.getElementById("k-form"), ...document.getElementById("k-form").querySelectorAll("*")].flatMap(marked).length,
        hidden: [...document.getElementById("k-hidden").querySelectorAll("*"), document.getElementById("k-hidden")].flatMap(marked).length,
        user: document.querySelector("#k-user [dir]").getAttribute("data-readela-dir"),
      };
    }, UNITS);
    assert.deepEqual(marks, {
      title: "rtl",
      persian: "rtl",
      english: "ltr",
      figure: "rtl",
      list: "rtl",
      item: "rtl",
      table: "rtl",
      quote: "rtl",
      caption: "rtl",
      units: "true,true,true,true,true,true",
      nested: 0,
      insideUnits: 0,
      inline: ",,,,",
      form: 0,
      hidden: 0,
      user: "rtl",
    });
  });

  await step("ChatGPT components: the figures of a statistical card stand where the site puts them, under Original, Auto, RTL and LTR alike", async () => {
    const figures = ["k-stat-1", "k-stat-1-label", "k-stat-2", "k-stat-2-label", "k-stat-3", "k-stat-4", "k-stats-note", "k-stats-badge", "k-chart-title", "k-option-1"];
    const auto = await textEdges(figures);
    // The site's own column reads right-to-left; a figure sits at the right of its cell.
    const cell = await parts.$eval("#k-stat-1", (element) => Math.round(element.parentElement.getBoundingClientRect().right));
    assert.ok(Math.abs(auto["k-stat-1"][1] - cell) <= 2, `2M ends at ${auto["k-stat-1"][1]}, its cell at ${cell}`);
    assert.ok(Math.abs(auto["k-stat-2"][1] - auto["k-stat-2-label"][1]) <= 2, "103K and its label end at the same side");
    await chooseOnParts("direction", "page");
    await parts.waitForFunction(() => document.querySelector("[data-readela-dir]") === null);
    assert.deepEqual(await textEdges(figures), auto, "Auto leaves every figure where Original has it");
    await chooseOnParts("direction", "rtl");
    await waitForMark(parts, "#k-p-en", "rtl");
    assert.deepEqual(await textEdges(figures), auto, "RTL");
    await chooseOnParts("direction", "ltr");
    await waitForMark(parts, "#k-p-fa", "ltr");
    assert.deepEqual(await textEdges(figures), auto, "LTR changes reading text, not the site's card");
    assert.equal(await parts.evaluate(() => document.querySelector("#k-stats [data-readela-dir], #k-poll [data-readela-dir]")), null);
    await chooseOnParts("direction", "auto");
    await waitForMark(parts, "#k-p-en", "ltr");
    await waitForMark(parts, "#k-p-fa", "rtl");
  });

  await step("ChatGPT components: under Paper and Night the text is the theme's and readable, and every card, chart, poll and control keeps the site's colours on the site's own ground", async () => {
    for (const scheme of schemes) {
      if (input) await parts.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await sleep(150);
      assert.equal(await parts.evaluate((value) => matchMedia(`(prefers-color-scheme: ${value})`).matches, scheme), true);
      const site = await parts.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const original = await siteFacts();
      // As the site made it, everything is readable; that is what has to stay true.
      const native = (await readability()).filter((entry) => entry.ratio < 4.5);
      assert.deepEqual(native, [], `the fixture itself, ${scheme}`);
      for (const [theme, palette] of Object.entries(THEMES)) {
        const label = `${theme} on ${scheme}`;
        await chooseOnParts("theme", theme);
        await parts.waitForFunction(
          (wanted) =>
            document.documentElement.getAttribute("data-readela-theme") === wanted &&
            document.querySelector("#k-reply").hasAttribute("data-readela-sheet") &&
            (document.querySelector("#k-stats").getAttribute("data-readela-island") ?? "") !== "",
          { polling: 100 },
          theme,
        );
        await sleep(150);

        // 1. Nothing in the reply is hard to read: reading text on the
        //    theme's surface, a unit's text on the site's ground.
        const faint = (await readability()).filter((entry) => entry.ratio < 4.5);
        assert.deepEqual(faint, [], label);

        // 2. Reading text is the theme's, whatever element carries it.
        const text = await colours(parts, ["#k-title", "#k-p-fa", "#k-p-en", "#k-li-1", "#k-td", "#k-caption", "#k-quote-p", "#k-chip-text", "#k-strong"]);
        for (const [selector, facts] of Object.entries(text)) {
          assert.ok(isColour(facts.color, palette.text) || isColour(facts.color, palette.muted), `${label}: ${selector} is ${facts.color}`);
          assert.ok(isColour(facts.background, palette.surface) || isColour(facts.background, palette.head), `${label}: ${selector} sits on ${facts.background}`);
        }
        const code = (await colours(parts, ["#k-code"]))["#k-code"];
        assert.ok(isColour(code.color, palette.codeText) && isColour(code.own, palette.code), `${label}: inline code is ${code.color} on ${code.own}`);

        // 3. What Readela owns and draws with a line is drawn clearly: the
        //    lines of a table and the bar of a quotation, at 3:1 or better.
        const lines = await parts.evaluate(() => ({
          row: getComputedStyle(document.querySelector("#k-tr-1")).borderBottomColor,
          bar: getComputedStyle(document.querySelector("#k-quote"), "::before").borderInlineStartColor,
        }));
        assert.ok(isColour(lines.row, palette.rule), `${label}: a table line is ${lines.row}`);
        assert.ok(isColour(lines.bar, palette.quote), `${label}: the bar of a quotation is ${lines.bar}`);
        assert.ok(contrast(hexRgb(palette.rule), hexRgb(palette.surface)) >= 3);
        assert.ok(contrast(hexRgb(palette.quote), hexRgb(palette.surface)) >= 3);

        // 4. Every unit stays the site's: its colours, fonts, borders, the
        //    ring and the fill of a control are what they are under Original,
        //    and the site's own ground is behind it unless it brings its own.
        assert.deepEqual(await siteFacts(), original, label);
        const units = await colours(parts, ["#k-stats", "#k-stat-1", "#k-chart", "#k-chart-image", "#k-flow", "#k-poll", "#k-option-1", "#k-checks", "#k-divider"]);
        for (const selector of ["#k-stats", "#k-stat-1", "#k-flow", "#k-poll", "#k-option-1", "#k-checks", "#k-divider"]) {
          assert.equal(units[selector].background, site, `${label}: ${selector} sits on ${units[selector].background}, the site's is ${site}`);
        }
        // The well of the chart is opaque: it is its own ground, with nothing added.
        assert.notEqual(units["#k-chart-image"].background, site);
        assert.equal(units["#k-chart"].island, "text");
        assert.equal(units["#k-stats"].island, "surface round text");
        assert.equal(units["#k-flow"].island.includes("surface"), true, "a drawing that is an image gets the ground it was drawn for");
        // A unit keeps its corners and its border.
        assert.equal(units["#k-stats"].radius, "12px");

        // 5. The form and everything in it are untouched; the page around the
        //    reply and the reader's own message are the site's.
        const untouched = await parts.evaluate(() => ({
          form: [document.getElementById("k-form"), ...document.getElementById("k-form").querySelectorAll("*")].filter((element) =>
            element.getAttributeNames().some((name) => name.startsWith("data-readela")),
          ).length,
          body: getComputedStyle(document.body).backgroundColor,
          user: document.querySelector("#k-user").closest("[data-readela-sheet]") === null,
          checked: document.querySelector('input[name="k-choice"]:checked').value,
        }));
        assert.deepEqual(untouched, { form: 0, body: site, user: true, checked: "b" });
      }
      await chooseOnParts("theme", "page");
      await parts.waitForFunction(() => document.querySelector("[data-readela-sheet], [data-readela-island]") === null);
      assert.deepEqual(await siteFacts(), original, `Original again, ${scheme}`);
    }
    if (input) await parts.emulateMediaFeatures([]);
  });

  await step("ChatGPT components: Readela Sans and the text size are for reading text; a unit keeps the site's own; Off leaves nothing behind", async () => {
    const before = await siteFacts();
    const proseFont = await parts.$eval("#k-p-fa", (element) => getComputedStyle(element).fontFamily);
    await chooseOnParts("font", "sans");
    await parts.waitForFunction(() => getComputedStyle(document.querySelector("#k-p-fa")).fontFamily.includes("Readela Sans"));
    await chooseOnParts("size", "125");
    await parts.waitForFunction(() => getComputedStyle(document.querySelector("#k-p-fa")).zoom === "1.25");
    assert.equal(await parts.$eval("#k-caption", (element) => getComputedStyle(element).fontFamily.includes("Readela Sans")), true);
    assert.deepEqual(await siteFacts(), before, "a unit keeps its font and its size");
    assert.equal(await parts.$eval("#k-stats", (element) => getComputedStyle(element).zoom), "1");
    await onParts((p) => press(p, "#enabled"));
    await parts.waitForFunction(() => document.querySelector("[data-readela-dir], [data-readela-unit]") === null);
    assert.deepEqual(await footprint(parts), { marked: 0, customProperties: 0 });
    assert.equal(await parts.$eval("#k-p-fa", (element) => getComputedStyle(element).fontFamily), proseFont);
    await onParts((p) => press(p, "#enabled"));
    await waitForMark(parts, "#k-p-fa", "rtl");
    await chooseOnParts("size", "page");
    await chooseOnParts("font", "page");
    await parts.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-font") && !document.documentElement.hasAttribute("data-readela-size"));
  });

  await step("a response that arrives whole is marked as it arrives, before the browser has laid it out", async () => {
    await chooseOnParts("theme", "paper");
    await parts.waitForFunction(() => document.querySelector("#k-reply").hasAttribute("data-readela-sheet"));
    const arrived = await parts.evaluate(async () => {
      const turn = document.querySelector("#k-thread section").cloneNode(true);
      for (const element of [turn, ...turn.querySelectorAll("*")]) {
        for (const name of element.getAttributeNames()) if (name.startsWith("data-readela")) element.removeAttribute(name);
        if (element.id) element.id = `${element.id}-again`;
      }
      turn.setAttribute("data-turn-key", "readela-components-turn-2");
      document.querySelector("#k-thread").append(turn);
      // The page's own task goes on; what observes the document has been told.
      await Promise.resolve();
      await Promise.resolve();
      const at = (id) => document.getElementById(`${id}-again`);
      return {
        persian: at("k-p-fa").getAttribute("data-readela-dir"),
        english: at("k-p-en").getAttribute("data-readela-dir"),
        sheet: at("k-reply").hasAttribute("data-readela-sheet"),
        unit: at("k-stats").hasAttribute("data-readela-unit"),
        card: at("k-stat-1").hasAttribute("data-readela-dir"),
        // Styled for the first time with the marks: the theme's colour, at once.
        colour: getComputedStyle(at("k-p-fa")).color,
      };
    });
    assert.deepEqual(
      { ...arrived, colour: isColour(arrived.colour, THEMES.paper.text) },
      { persian: "rtl", english: "ltr", sheet: true, unit: true, card: false, colour: true },
    );
    // What has to be measured follows a moment later: the site's ground behind a unit.
    await parts.waitForFunction(() => (document.getElementById("k-stats-again").getAttribute("data-readela-island") ?? "").includes("surface"), { polling: 100 });
    await parts.evaluate(() => document.querySelector('[data-turn-key="readela-components-turn-2"]').remove());
    await chooseOnParts("theme", "page");
    await parts.waitForFunction(() => document.querySelector("[data-readela-sheet], [data-readela-island]") === null);
  });

  // -------------------------------------------------------------------------
  // ChatGPT: replies that hold a draft the reader can edit in place, and
  // parts of a reply that Readela has never seen (the page was opened above)

  await step("ChatGPT: a reply that holds a draft the reader can edit keeps its reading theme; the draft stays the site's, whole, and nothing in it is read or written", async () => {
    await waitForMark(drafts, "#w-before", "rtl");
    await drafts.waitForFunction(() => window.draftsReady === true);
    await sleep(300);
    const original = await draftFacts();
    assert.equal(original.inFields, 0, "nothing in a field is marked once it is somewhere to type");
    assert.equal(original.sheets, "false,false", "no surface without a reading theme");
    for (const theme of ["paper", "night"]) {
      await chooseOnDrafts("theme", theme);
      await drafts.waitForFunction(() => document.querySelector("#m-reply").hasAttribute("data-readela-sheet"));
      // Shown anew: the theme is there from the start, and stays when the
      // fields become editable a moment later.
      await drafts.reload({ waitUntil: "load" });
      await drafts.waitForFunction(() => document.querySelector("#w-reply").hasAttribute("data-readela-sheet"), { polling: 50 });
      await drafts.waitForFunction(() => window.draftsReady === true);
      await sleep(600);
      await drafts.waitForFunction(() => (document.querySelector("#m-card").getAttribute("data-readela-island") ?? "").includes("surface"), { polling: 100 });
      const facts = await draftFacts();
      const [surface, text] = facts.page.split(" / ");
      assert.equal(facts.sheets, "true,true", `${theme}: both replies are reading surfaces`);
      assert.equal(facts.tops, "true,true,true,true", theme);
      for (const colour of facts.colours) assert.ok(isColour(colour, THEMES[theme].text), `${theme}: reading text is the theme's (${colour})`);
      // The draft and the unknown part stand on the site's own ground, in the site's own colours.
      for (const [index, island] of facts.islands.entries()) {
        assert.ok(island.includes("surface"), `${theme}: part ${index} is kept on the site's ground (${island})`);
        assert.equal(facts.grounds[index], surface, `${theme}: part ${index}`);
      }
      for (const id of ["w-h", "w-p", "w-li", "m-p", "m-card", "m-card-h", "m-card-p"]) {
        assert.equal(facts.looks[id], original.looks[id], `${theme}: ${id} looks as the site made it`);
        assert.ok(facts.looks[id].startsWith(text), `${theme}: ${id} is in the site's text colour`);
      }
      assert.equal(facts.inFields, 0, `${theme}: nothing in a field is marked`);
      assert.equal(facts.inCard, 0, theme);
      assert.equal(facts.text, original.text, `${theme}: no text is changed`);
    }
    await chooseOnDrafts("theme", "page");
    await drafts.waitForFunction(() => document.querySelector("[data-readela-sheet], [data-readela-island]") === null);
  });

  await step("ChatGPT: a part of a reply that Readela has never seen stays the site's in direction, font and size, with and without a reading theme, and is no place for a bookmark", async () => {
    await chooseOnDrafts("theme", "page");
    await drafts.waitForFunction(() => document.querySelector("[data-readela-sheet], [data-readela-island]") === null);
    await chooseOnDrafts("direction", "page");
    await drafts.waitForFunction(() => document.querySelector("[data-readela-dir]") === null);
    const site = (await draftFacts()).looks;
    // Every reading aspect at once, and no reading theme: Original appearance.
    await chooseOnDrafts("direction", "ltr");
    await chooseOnDrafts("font", "sans");
    await chooseOnDrafts("size", "125");
    await drafts.waitForFunction(() => getComputedStyle(document.querySelector("#m-before")).zoom === "1.25" && document.querySelector("#m-before").getAttribute("data-readela-dir") === "ltr");
    const facts = await draftFacts();
    assert.equal(facts.units, "found,found,found", "each part is noted as the site's");
    assert.deepEqual(facts.islands, ["none", "none", "none"], "and coloured by nothing where no theme is on");
    assert.equal(facts.inCard, 0, "nothing in it is given a direction or taken for reading text");
    assert.equal(facts.inFields, 0);
    for (const id of ["m-card", "m-card-h", "m-card-p", "w-h", "w-p", "w-li", "m-p"]) assert.equal(facts.looks[id], site[id], `${id} keeps the site's direction, font and size`);
    assert.match(await drafts.$eval("#m-after", (element) => getComputedStyle(element).fontFamily), /Readela Sans/);

    // A selection inside such a part does not make it a place: the bookmark
    // goes to reading text, or nowhere.
    const tab = await tabInFront(drafts);
    for (const id of ["m-card-p", "w-p"]) {
      await select(id, drafts);
      assert.deepEqual(await askTabs([tab], "set"), ["saved"]);
      const where = await drafts.evaluate(() => {
        const place = document.querySelector("[data-readela-mark]");
        return { id: place?.id ?? null, inside: place?.closest("#m-card, #w-slot, #m-slot") !== null };
      });
      assert.equal(where.inside, false, `selected ${id}; the place is ${where.id}`);
      assert.deepEqual(await askTabs([tab], "clear"), ["none"]);
    }
    await drafts.evaluate(() => getSelection().removeAllRanges());

    await chooseOnDrafts("size", "page");
    await chooseOnDrafts("font", "page");
    await chooseOnDrafts("direction", "auto");
    await waitForMark(drafts, "#m-before", "rtl");
    await drafts.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-font") && !document.documentElement.hasAttribute("data-readela-size"));
  });

  await step("ChatGPT: a part that stays the site's is readable on the first frame the browser paints, whether it arrives with its reply or after it", async () => {
    for (const scheme of schemes) {
      if (input) await drafts.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      // The reading theme opposite to the site's own: text made for the
      // site's ground would be lost on the theme's.
      const theme = scheme === "dark" ? "paper" : "night";
      await chooseOnDrafts("theme", theme);
      await drafts.waitForFunction(() => (document.querySelector("#m-card").getAttribute("data-readela-island") ?? "").includes("surface"), { polling: 100 });
      for (const arrive of ["arriveWhole", "arrivePart"]) {
        const first = await drafts.evaluate((name) => window[name](), arrive);
        const label = `${scheme} site, ${theme}, ${arrive}: ${JSON.stringify(first)}`;
        assert.ok((first.marks ?? "").includes("surface"), label);
        assert.ok(contrast(rgb(first.text), rgb(first.ground)) >= 4.5, label);
        assert.ok(contrast(rgb(first.heading), rgb(first.ground)) >= 4.5, label);
      }
    }
    if (input) await drafts.emulateMediaFeatures([]);
    await chooseOnDrafts("theme", "page");
    await drafts.waitForFunction(() => document.querySelector("[data-readela-sheet], [data-readela-island]") === null);
  });

  await step("when the system changes between light and dark, the site's own colours are measured again, without an error; Off stops listening", async () => {
    if (!input) {
      // This browser's colour scheme is fixed for a launch (see `start`).
      report.schemeChange = "not run: the colour scheme cannot be changed while this browser runs";
      return;
    }
    const surface = () => drafts.evaluate(() => document.documentElement.style.getPropertyValue("--readela-site-surface"));
    const scheme = (value) => drafts.emulateMediaFeatures([{ name: "prefers-color-scheme", value }]);
    await scheme("light");
    await chooseOnDrafts("theme", "night");
    await drafts.waitForFunction(() => document.documentElement.style.getPropertyValue("--readela-site-surface") === "rgb(255, 255, 255)", { polling: 100 });
    draftErrors.length = 0;
    for (const [value, ground] of [["dark", "rgb(33, 33, 33)"], ["light", "rgb(255, 255, 255)"], ["dark", "rgb(33, 33, 33)"]]) {
      await scheme(value);
      await drafts.waitForFunction((wanted) => document.documentElement.style.getPropertyValue("--readela-site-surface") === wanted, { polling: 100, timeout: 5000 }, ground).catch(() => {});
      assert.equal(await surface(), ground, `after the system turned ${value}`);
      assert.equal(await drafts.$eval("#m-card", (element) => getComputedStyle(element).backgroundColor), ground, "a part that stays the site's follows");
    }
    assert.deepEqual(draftErrors, [], "no error on a change of colour scheme");
    // Off: the colours are let go, and a later change is no one's business.
    await onDrafts((p) => press(p, "#enabled"));
    await drafts.waitForFunction(() => document.documentElement.style.getPropertyValue("--readela-site-surface") === "");
    await scheme("light");
    await sleep(300);
    assert.equal(await surface(), "");
    assert.deepEqual(draftErrors, []);
    await onDrafts((p) => press(p, "#enabled"));
    await chooseOnDrafts("theme", "page");
    await drafts.emulateMediaFeatures([]);
    await waitForMark(drafts, "#m-before", "rtl");
  });

  // -------------------------------------------------------------------------
  // Claude: the second site adapter, with the same extension and preferences

  const claude = await openFixture(browser, requests, CLAUDE_FIXTURE_URL);
  const onClaude = async (action) => {
    await front(popup);
    await action(popup);
    await front(claude);
  };

  await begin("claude", claude);
  await step("Claude: the content script runs on claude.ai and reads message content only", async () => {
    await waitForMark(claude, "#c-p-en-start", "rtl");
    const outside = ["#c-ui-p", "#c-nav-title", "#c-page-button", "#c-composer", "#c-input", "#c-input-p", "#c-send"];
    for (const [selector, fact] of Object.entries(await inspect(claude, outside))) assert.deepEqual(fact.marks, [], selector);
    await claude.click("#c-input");
    await claude.keyboard.type(" abc");
    await sleep(200);
    assert.match(await claude.$eval("#c-input", (element) => element.textContent), /abc/);
    for (const [selector, fact] of Object.entries(await inspect(claude, ["#c-input", "#c-input-p"]))) {
      assert.deepEqual(fact.marks, [], selector);
    }
  });

  await step("Claude: mixed-direction replies and the reader's own messages read correctly", async () => {
    const facts = await inspect(claude, [
      "#c-p-en-start", "#c-h-fa", "#c-user", "#c-quote-fa-p", "#c-table-fa", "#c-th-fa", "#c-p-en", "#c-user-rich-p",
    ]);
    for (const selector of ["#c-p-en-start", "#c-h-fa", "#c-user", "#c-quote-fa-p", "#c-table-fa", "#c-th-fa"]) {
      assert.equal(facts[selector].direction, "rtl", selector);
    }
    assert.equal(facts["#c-user"].unicodeBidi, "isolate", "first-strong handling on the own message is overridden");
    assert.equal(facts["#c-p-en"].mark, "ltr");
    assert.equal(facts["#c-user-rich-p"].mark, "ltr");
    assert.ok((await characterLeft(claude, "#c-p-en-start", "T")) > (await characterLeft(claude, "#c-p-en-start", ".", true)));
    assert.ok((await characterLeft(claude, "#c-user", "T")) > (await characterLeft(claude, "#c-user", ".")));
  });

  await step("Claude: lists and quotations follow the direction; the site's own spacing is not rearranged", async () => {
    const facts = await inspect(claude, ["#c-ul-fa", "#c-li-fa-1", "#c-quote-fa", "#c-ul-en", "#c-li-en-1", "#c-quote-en"]);
    assert.equal(facts["#c-ul-fa"].direction, "rtl");
    assert.equal(facts["#c-li-fa-1"].direction, "rtl");
    assert.equal(parseFloat(facts["#c-ul-fa"].paddingRight), 32, "marker room at the reading start");
    assert.equal(parseFloat(facts["#c-ul-fa"].paddingLeft), 0);
    assert.equal(parseFloat(facts["#c-quote-fa"].borderRightWidth), 2, "quotation bar at the reading start");
    assert.equal(parseFloat(facts["#c-quote-fa"].borderLeftWidth), 0);
    // Left-to-right content keeps exactly the layout the site gives it.
    assert.equal(facts["#c-ul-en"].direction, "ltr");
    assert.equal(parseFloat(facts["#c-ul-en"].paddingLeft), 28);
    assert.equal(parseFloat(facts["#c-ul-en"].paddingRight), 32);
    assert.equal(parseFloat(facts["#c-quote-en"].borderLeftWidth), 2);
    assert.equal(parseFloat(facts["#c-quote-en"].paddingLeft), 8);
    assert.equal(parseFloat(facts["#c-quote-en"].paddingRight), 32);
    // This layout moves by itself with the direction, so nothing is mirrored.
    assert.equal((await footprint(claude)).customProperties, 0);
    await claude.screenshot({ path: path.join(results, `${name}-claude-fixture.png`) });
  });

  await step("Claude: code, mathematics and web addresses stay left-to-right; text is unchanged", async () => {
    const facts = await inspect(claude, ["#c-inline-code", "#c-code-block", "#c-code", "#c-math", "#c-link-url"]);
    for (const selector of ["#c-inline-code", "#c-code-block", "#c-math", "#c-link-url"]) {
      assert.equal(facts[selector].direction, "ltr", selector);
    }
    assert.equal(facts["#c-inline-code"].unicodeBidi, "isolate");
    assert.equal(facts["#c-code-block"].mark, null);
    assert.match(facts["#c-code"].fontFamily, /monospace/);
    const same = await claude.evaluate((source) => {
      const original = new DOMParser().parseFromString(source, "text/html");
      const live = document.querySelector("#c-transcript");
      const selection = getSelection();
      selection.selectAllChildren(document.querySelector("#c-p-inline"));
      const selected = selection.toString();
      selection.removeAllRanges();
      return {
        text: live.textContent === original.querySelector("#c-transcript").textContent,
        elements: live.querySelectorAll("*").length === original.querySelectorAll("#c-transcript *").length,
        selected: selected === original.querySelector("#c-p-inline").textContent,
        href: document.querySelector("#c-link-url").href,
      };
    }, claudeSource);
    assert.deepEqual(same, { text: true, elements: true, selected: true, href: "https://www.typescriptlang.org/docs/" });
  });

  await step("Claude: the shared preferences apply here too, and only to message content", async () => {
    const before = await inspect(claude, ["#c-ui-p", "#c-code"]);
    await onClaude(async (p) => {
      await press(p, 'input[name="font"][value="sans"]');
      await press(p, 'input[name="size"][value="125"]');
    });
    await claude.waitForFunction(() => document.documentElement.getAttribute("data-readela-size") === "125");
    // One preference set: the ChatGPT page received the same change.
    await page.waitForFunction(() => document.documentElement.getAttribute("data-readela-size") === "125");
    const after = await inspect(claude, ["#c-p-en-start", "#c-user", "#c-ul-fa", "#c-li-fa-1", "#c-ui-p", "#c-code"]);
    assert.equal(Number(after["#c-p-en-start"].zoom), 1.25);
    assert.equal(Number(after["#c-user"].zoom), 1.25);
    assert.equal(Number(after["#c-ul-fa"].zoom), 1.25);
    assert.equal(Number(after["#c-li-fa-1"].zoom), 1);
    assert.match(after["#c-p-en-start"].fontFamily, /^"?Readela Sans Arabic(?: Text)?"?, "?Readela Sans Latin"?, system-ui/);
    assert.equal(after["#c-code"].fontFamily, before["#c-code"].fontFamily);
    assert.equal(Number(after["#c-ui-p"].zoom), 1, "page text outside messages is not scaled");
    assert.equal(after["#c-ui-p"].fontFamily, before["#c-ui-p"].fontFamily);
    assert.equal(
      await claude.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      true,
      "no horizontal scrolling introduced",
    );
  });

  await step("Claude: turning Readela off restores the page exactly; while off, new content is left alone", async () => {
    await onClaude((p) => press(p, "#enabled"));
    await claude.waitForFunction(() => document.querySelector("[data-readela-dir]") === null);
    assert.deepEqual(await footprint(claude), { marked: 0, customProperties: 0 });
    const state = await claude.evaluate((source) => {
      const original = new DOMParser().parseFromString(source, "text/html");
      const strip = (html) => html.replace(/\s+/g, " ");
      const same =
        strip(document.querySelector("#c-transcript").innerHTML) === strip(original.querySelector("#c-transcript").innerHTML);
      const paragraph = document.createElement("p");
      paragraph.id = "c-while-off";
      paragraph.textContent = "Vite در حالت خاموش";
      document.querySelector("#c-markdown-fa").append(paragraph);
      return {
        same,
        rootAttributes: document.documentElement.getAttributeNames().sort(),
        ownMessage: getComputedStyle(document.querySelector("#c-user")).unicodeBidi,
      };
    }, claudeSource);
    assert.deepEqual(state, { same: true, rootAttributes: ["dir", "lang"], ownMessage: "plaintext" });
    await sleep(400);
    assert.deepEqual(await footprint(claude), { marked: 0, customProperties: 0 });
    await onClaude((p) => press(p, "#enabled"));
    await waitForMark(claude, "#c-while-off", "rtl");
  });

  await step("Claude: streamed replies and conversation navigation are followed", async () => {
    await claude.evaluate(async () => {
      const pause = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));
      const message = document.createElement("div");
      message.dataset.testid = "assistant-message";
      message.dataset.isStreaming = "true";
      message.id = "c-stream";
      const markdown = document.createElement("div");
      markdown.className = "progressive-markdown";
      const paragraph = document.createElement("p");
      paragraph.id = "c-p-stream";
      paragraph.textContent = "Vite";
      markdown.append(paragraph);
      message.append(markdown);
      document.querySelector("#c-transcript").append(message);
      await pause(1500);
      window.readelaFirstMark = paragraph.getAttribute("data-readela-dir");
      for (const piece of [" یک", " ابزار", " ساخت", " سریع", " برای", " پروژه‌های", " front-end", " است", "."]) {
        paragraph.firstChild.appendData(piece);
        await pause();
      }
      const list = document.createElement("ul");
      list.id = "c-ul-stream";
      list.className = "list-disc ps-7";
      markdown.append(list);
      for (const text of ["راه‌اندازی سریع", "به‌روزرسانی آنی"]) {
        const item = document.createElement("li");
        list.append(item);
        for (const word of text.split(" ")) {
          item.append(document.createTextNode(`${word} `));
          await pause();
        }
      }
      markdown.className = "standard-markdown";
      message.dataset.isStreaming = "false";
    });
    assert.equal(
      await claude.evaluate(() => window.readelaFirstMark),
      "ltr",
      "the first streamed word alone reads left-to-right",
    );
    await waitForMark(claude, "#c-p-stream", "rtl");
    await waitForMark(claude, "#c-ul-stream", "rtl");
    await waitForMark(claude, "#c-ul-stream li:last-child", "rtl");

    await claude.evaluate(() => {
      history.pushState({}, "", "/chat/readela-fixture-2");
      const transcript = document.querySelector("#c-transcript");
      transcript.replaceChildren();
      const message = document.createElement("div");
      message.dataset.testid = "assistant-message";
      message.dataset.isStreaming = "false";
      const markdown = document.createElement("div");
      markdown.className = "standard-markdown";
      for (const [id, text] of [
        ["c-nav-fa", "Rust یک زبان سیستمی است."],
        ["c-nav-en", "It has no garbage collector."],
      ]) {
        const paragraph = document.createElement("p");
        paragraph.id = id;
        paragraph.textContent = text;
        markdown.append(paragraph);
      }
      message.append(markdown);
      transcript.append(message);
    });
    await waitForMark(claude, "#c-nav-fa", "rtl");
    await waitForMark(claude, "#c-nav-en", "ltr");

    await onClaude((p) => press(p, '[data-look="original"]'));
    await claude.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-size"));
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-readela-size"));
  });

  await step("Claude: Paper and Night colour the response only; a table's own wrapper is part of the same surface", async () => {
    const chooseOnClaude = (group, value) => onClaude((p) => press(p, `input[name="${group}"][value="${value}"]`));
    // The conversation of the earlier checks was replaced; start from the fixture again.
    await claude.goto(CLAUDE_FIXTURE_URL, { waitUntil: "load" });
    await waitForMark(claude, "#c-p-en-start", "rtl");
    await chooseOnClaude("theme", "paper");
    await claude.waitForFunction(() => document.querySelector("#c-markdown-fa").hasAttribute("data-readela-sheet"));
    const sheets = await claude.evaluate(() => ({
      table: document.querySelector(".md-table-scroll").getAttribute("data-readela-sheet"),
      code: document.querySelector("#c-code-frame").getAttribute("data-readela-island"),
      ownMessages: [...document.querySelectorAll('[data-testid="user-message"]')].every(
        (message) => message.closest("[data-readela-sheet]") === null && message.querySelector("[data-readela-sheet], [data-readela-island]") === null,
      ),
      outside: document.querySelector("#c-ui").hasAttribute("data-readela-sheet"),
      surfaces: document.querySelectorAll('[data-readela-sheet=""]').length,
    }));
    assert.deepEqual(sheets, { table: "inner", code: "surface round text", ownMessages: true, outside: false, surfaces: 2 });
    await chooseOnClaude("theme", "page");
    await claude.waitForFunction(() => document.querySelector("[data-readela-sheet]") === null);
    for (const scheme of schemes) {
      if (input) await claude.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await sleep(100);
      assert.equal(await claude.evaluate((value) => matchMedia(`(prefers-color-scheme: ${value})`).matches, scheme), true);
      await checkReadingThemes({ name, page: claude, choose: chooseOnClaude, scheme, parts: CLAUDE_PARTS, report });
    }
    if (input) await claude.emulateMediaFeatures([]);
  });

  await step("Claude: a place is saved in a response with the row the site numbers, and found again after a reload", async () => {
    const tab = await tabOf("Claude");
    assert.ok(Number.isInteger(tab));
    await loadPopup(popup, `${popupUrl}?tab=${tab}`);
    await waitUntilShown(popup, "#place-save");
    await select("c-quote-fa-p", claude);
    await placeButton("save", claude);
    await waitForPlace(claude, "c-quote-fa-p");
    // The popup says so only once the place is stored.
    await waitForNote(SAVED);
    const [item] = (await storedMarks()).items;
    assert.match(item.m, /^[0-9a-f]{16}$/);
    assert.equal(item.n, 1, "the row of the response");
    await claude.reload({ waitUntil: "load" });
    await waitForPlace(claude, "c-quote-fa-p");
    // The chat header lies over the top of the transcript and lets the pointer
    // through. A paragraph that begins under it is passed over all the same.
    await claude.evaluate(() => getSelection().removeAllRanges());
    await putAt("c-p-en-start", 40, claude, "#c-scroller");
    const covered = await claude.evaluate(() => {
      const band = document.querySelector("#c-header .chat-header-band").getBoundingClientRect();
      const box = document.querySelector("#c-p-en-start").getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 6);
      return { begins: box.top < band.bottom, pointerSeesIt: hit?.id === "c-p-en-start" };
    });
    assert.deepEqual(covered, { begins: true, pointerSeesIt: true }, "under the header, and a hit test does not notice");
    await placeButton("save", claude);
    await waitForPlace(claude, "c-p-inline");
    await waitForNote(SAVED);
    // Return from elsewhere lands it clear of that header.
    await scrollTo("end", claude, "#c-scroller");
    await placeButton("return", claude);
    await waitForNote("You are back at your place.");
    assert.equal(await inView("c-p-inline", claude, "#c-scroller"), true, "clear of the header");
    assert.equal(await claude.$eval("#c-row-this", (element) => element.hasAttribute("data-readela-saved")), true);
    assert.deepEqual(
      await claude.evaluate(() => [...document.querySelectorAll("[data-readela-saved]")].map((element) => element.id)),
      ["c-row-this"],
    );
    // A selection in the reader's own message saves nothing there.
    await claude.evaluate(() => getSelection().selectAllChildren(document.querySelector("#c-user-rich-p")));
    await placeButton("save", claude);
    await waitForNote(SAVED);
    assert.equal(await claude.$eval("#c-user-rich-bubble", (element) => element.querySelector("[data-readela-mark]")), null);
    assert.equal((await places(claude)).length, 1);
    await claude.evaluate(() => getSelection().removeAllRanges());
    await placeButton("clear", claude);
    await waitForNote("Place removed.");
    assert.deepEqual(await places(claude), []);
  });

  await step("Claude: a conversation whose row carries another address is bookmarked in the sidebar by the row the site marks as shown", async () => {
    const marked = () => claude.evaluate(() => [...document.querySelectorAll("[data-readela-saved]")].map((element) => element.id).sort());
    const rowsAre = async (ids, where = "") => {
      try {
        await claude.waitForFunction(
          (wanted) => [...document.querySelectorAll("[data-readela-saved]")].map((element) => element.id).sort().join() === wanted,
          { timeout: 8000, polling: 100 },
          [...ids].sort().join(),
        );
      } catch {
        throw new Error(`rows marked: ${JSON.stringify(await marked())}, expected ${JSON.stringify(ids)} (${where})`);
      }
    };
    const shown = (id) =>
      claude.evaluate((wanted) => {
        for (const link of document.querySelectorAll("[data-row-main-button]")) {
          link.toggleAttribute("aria-current", false);
          link.closest("[data-row]").toggleAttribute("data-selected", false);
        }
        if (wanted === null) return;
        document.querySelector(`#${wanted}`).setAttribute("aria-current", "page");
        document.querySelector(`#${wanted}`).closest("[data-row]").setAttribute("data-selected", "focused");
      }, id);
    const geometry = () =>
      claude.evaluate(() => {
        const box = (selector) => JSON.stringify(document.querySelector(selector).getBoundingClientRect());
        return { link: box("#c-row-this"), title: box("#c-row-this-title"), row: box("#c-row-this-frame") };
      });
    const claudePopup = `${popupUrl}?tab=${await tabOf("Claude")}`;
    await loadPopup(popup, claudePopup);
    await waitForState("Save my place · none");
    assert.deepEqual(await marked(), [], "nothing is bookmarked, nothing is marked");
    // The row of this conversation does not name it: /cowork/cse_… for /chat/….
    assert.deepEqual(
      await claude.evaluate(() => ({
        page: location.pathname,
        row: document.querySelector("#c-row-this").getAttribute("href"),
        current: [...document.querySelectorAll('[aria-current="page"]')].map((element) => element.id),
      })),
      { page: "/chat/readela-fixture", row: "/cowork/cse_01ReadelaFixtureThis0000aa", current: ["c-row-this"] },
    );
    const before = await geometry();

    // Bookmark: the row appears, and the place names the row by a fingerprint.
    await select("c-quote-fa-p", claude);
    await placeButton("save", claude);
    await waitForNote("Place saved.");
    await rowsAre(["c-row-this"], "check 1");
    let [item] = (await storedMarks()).items;
    assert.match(item.r, /^[0-9a-f]{16}$/);
    assert.deepEqual(Object.keys(item).sort(), ["a", "b", "f", "i", "k", "m", "n", "p", "r", "s", "t"]);
    assert.doesNotMatch(JSON.stringify(await storedMarks()), /cowork|cse_|ReadelaFixture|TypeScript|chat\/|readela-fixture/i, "no address, identifier or title is stored");
    await claude.evaluate(() => getSelection().removeAllRanges());

    // The same bookmark as on the other site, a little further out: this
    // row's text begins 6px in, so the bookmark sits on the row's edge, inside
    // what the list shows, clear of the text.
    const drawn = await claude.evaluate(() => {
      const link = document.querySelector("#c-row-this");
      const mark = getComputedStyle(link, "::after");
      const row = document.querySelector("#c-row-this-frame").getBoundingClientRect();
      const list = document.querySelector("#c-rows").getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("#c-row-this-title"));
      const words = range.getClientRects()[0];
      const left = row.left + parseFloat(mark.left);
      return {
        value: link.getAttribute("data-readela-saved"),
        size: `${parseFloat(mark.width)}x${parseFloat(mark.height)}`,
        position: mark.position,
        pointer: mark.pointerEvents,
        shape: mark.clipPath.startsWith("polygon("),
        insideList: left >= list.left - 0.5,
        clearOfText: left + parseFloat(mark.width) <= words.left + 0.5,
        centred: Math.abs(row.top + parseFloat(mark.top) + parseFloat(mark.marginTop) + parseFloat(mark.height) / 2 - (row.top + row.height / 2)) <= 0.5,
        clickGoesTo: document.elementFromPoint(left + 4, row.top + row.height / 2)?.closest("a")?.id ?? null,
        at: { x: left + 3, y: row.top + row.height / 2 - 3 },
      };
    });
    assert.deepEqual(
      { ...drawn, at: null },
      { value: "edge", size: "8x14", position: "absolute", pointer: "none", shape: true, insideList: true, clearOfText: true, centred: true, clickGoesTo: "c-row-this", at: null },
    );
    assert.ok(near(await pixelAt(claude, drawn.at.x, drawn.at.y), hexRgb(PAGE_MARK.mark), 12), "the bookmark is painted on the row's edge");
    assert.deepEqual(await geometry(), before, "the row is laid out as the site made it");
    await claude.screenshot({ path: path.join(results, `${name}-claude-sidebar-saved.png`), clip: { x: 0, y: 0, width: 240, height: 240 } });
    if (input) {
      // With the system's colours the shape is still there, in the system's highlight.
      const session = await claude.createCDPSession();
      await session.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
      const forced = await claude.evaluate(() => {
        const mark = getComputedStyle(document.querySelector("#c-row-this"), "::after");
        return { content: mark.content, size: `${parseFloat(mark.width)}x${parseFloat(mark.height)}`, clip: mark.clipPath.startsWith("polygon("), transparent: mark.backgroundColor === "rgba(0, 0, 0, 0)" };
      });
      assert.deepEqual(forced, { content: '""', size: "8x14", clip: true, transparent: false });
      await session.send("Emulation.setEmulatedMedia", { features: [] });
      await session.detach();
    }

    // Update: it stays, and the total stays.
    await select("c-p-inline", claude);
    await placeButton("save", claude);
    await waitForNote("Your place is now here.");
    await rowsAre(["c-row-this"], "check 2");
    assert.equal(await state(), "Move here · 1 conversation");
    await claude.evaluate(() => getSelection().removeAllRanges());

    // The list renders its rows again, and a row is added: the bookmark is put back.
    await claude.evaluate(() => {
      const list = document.querySelector("#c-rows");
      list.replaceChildren(...[...list.children].map((entry) => {
        const copy = entry.cloneNode(true);
        for (const link of copy.querySelectorAll("[data-readela-saved]")) link.removeAttribute("data-readela-saved");
        return copy;
      }));
    });
    await rowsAre(["c-row-this"], "check 3");

    // Another conversation, listed the same way: no bookmark there yet, and
    // the first row keeps its own.
    await claude.evaluate(() => history.pushState({}, "", "/chat/readela-fixture-9"));
    await shown("c-row-other");
    await loadPopup(popup, claudePopup);
    await waitForState("Save my place · 1 conversation");
    await rowsAre(["c-row-this"], "check 4");
    await select("c-quote-fa-p", claude);
    await placeButton("save", claude);
    await waitForNote("Place saved.");
    await rowsAre(["c-row-other", "c-row-this"], "check 5");
    assert.equal(await state(), "Move here · 2 conversations");
    await claude.evaluate(() => getSelection().removeAllRanges());

    // A conversation whose row does name it needs no fingerprint.
    await claude.evaluate(() => history.pushState({}, "", "/chat/readela-fixture-7"));
    await shown("c-row-plain");
    await loadPopup(popup, claudePopup);
    await waitForState("Save my place · 2 conversations");
    await select("c-quote-fa-p", claude);
    await placeButton("save", claude);
    await waitForNote("Place saved.");
    await rowsAre(["c-row-other", "c-row-plain", "c-row-this"], "check 6");
    assert.equal("r" in (await storedMarks()).items.at(-1), false);
    await claude.evaluate(() => getSelection().removeAllRanges());

    // Removed there: its row loses the bookmark, the others keep theirs.
    await placeButton("clear", claude);
    await waitForNote("Place removed.");
    await rowsAre(["c-row-other", "c-row-this"], "check 7");
    assert.equal(await state(), "Save my place · 2 conversations");

    // Back in the first conversation. Its place as an earlier build stored
    // it, without the row: the row is learned from the site's own mark on the
    // row shown, and the bookmark comes back.
    await claude.evaluate(() => history.pushState({}, "", "/chat/readela-fixture"));
    await shown("c-row-this");
    await loadPopup(popup, claudePopup);
    await waitForState("Move here · 2 conversations");
    const known = (await storedMarks()).items.find((entry) => entry.k === item.k).r;
    await popup.evaluate(async (key) => {
      const extension = globalThis.browser ?? globalThis.chrome;
      const marks = (await extension.storage.local.get("readela.marks"))["readela.marks"];
      for (const entry of marks.items) if (entry.k === key) delete entry.r;
      await extension.storage.local.set({ "readela.marks": marks });
    }, item.k);
    await front(claude);
    await rowsAre(["c-row-other", "c-row-this"], "check 8");
    assert.equal((await storedMarks()).items.find((entry) => entry.k === item.k).r, known, "the same fingerprint, learned again");
    assert.equal((await storedMarks()).items.length, 2);

    // The site's own navigation uses the same link hook. Marked as the page
    // shown, it is never taken for a conversation's row.
    await popup.evaluate(async (key) => {
      const extension = globalThis.browser ?? globalThis.chrome;
      const marks = (await extension.storage.local.get("readela.marks"))["readela.marks"];
      for (const entry of marks.items) if (entry.k === key) delete entry.r;
      await extension.storage.local.set({ "readela.marks": marks });
    }, item.k);
    await shown("c-row-page");
    await front(claude);
    await rowsAre(["c-row-other"], "check 9");
    await sleep(2600);
    assert.deepEqual(await marked(), ["c-row-other"]);
    assert.equal("r" in (await storedMarks()).items.find((entry) => entry.k === item.k), false, "nothing was learned from a navigation link");
    await shown("c-row-this");
    // The row shown is looked at again when the list changes.
    await claude.evaluate(() => document.querySelector("#c-rows").append(document.querySelector("#c-rows [data-row-key]")));
    await rowsAre(["c-row-other", "c-row-this"], "check 10");

    // The other bookmark is removed somewhere else (another tab).
    await popup.evaluate(async (key) => {
      const extension = globalThis.browser ?? globalThis.chrome;
      const marks = (await extension.storage.local.get("readela.marks"))["readela.marks"];
      marks.items = marks.items.filter((entry) => entry.k === key);
      await extension.storage.local.set({ "readela.marks": marks });
    }, item.k);
    await rowsAre(["c-row-this"], "check 11");

    // Off hides every bookmark and keeps what is stored; on brings them back.
    await onClaude((p) => press(p, "#enabled"));
    await rowsAre([], "check 12");
    assert.equal((await storedMarks()).items.length, 1);
    await onClaude((p) => press(p, "#enabled"));
    await rowsAre(["c-row-this"], "check 13");

    // A reload: the bookmark is there again, from what is stored alone.
    await claude.reload({ waitUntil: "load" });
    await rowsAre(["c-row-this"], "check 14");
    [item] = (await storedMarks()).items;
    assert.match(item.r, /^[0-9a-f]{16}$/);

    // Remove: gone.
    await loadPopup(popup, claudePopup);
    await waitForState("Move here · 1 conversation");
    await placeButton("clear", claude);
    await waitForNote("Place removed.");
    await rowsAre([], "check 15");
    assert.equal(await state(), "Save my place · none");
    assert.deepEqual((await storedMarks()).items, []);
  });

  // -------------------------------------------------------------------------
  // A long conversation as a virtual list: only the rows near the viewport are
  // in the document, and every reply ends with the same sentence.

  const LONG = "#l-scroller";
  const rows = () => claude.evaluate(() => window.readelaRows());
  // Row 21 is a reply some way up from the end; rows are 90px and 310px tall in turn.
  const ROW_21_TOP = 10 * 400 + 90;
  const awayFromPlace = async (to) => {
    await scrollTo(to, claude, LONG);
    await claude.waitForFunction(() => !window.readelaRows().includes(21), { polling: 100 });
    await waitForNoPlace(claude);
  };

  await step("a place in a response that is not in the document is found on Return by a bounded search, and nothing identical is taken for it", async () => {
    await claude.goto(LONG_FIXTURE_URL, { waitUntil: "load" });
    await claude.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 200 });
    await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Claude")}`);
    await waitUntilShown(popup, "#place-save");
    // The conversation opened at its end; most of it is not in the document.
    const atEnd = await rows();
    assert.ok(atEnd.length < 12 && atEnd.includes(59) && !atEnd.includes(21), `rows ${atEnd}`);

    // The closing sentence of reply 21: the same words end every reply.
    await scrollTo(ROW_21_TOP - 120, claude, LONG);
    await claude.waitForFunction(() => document.querySelector("#l-same-21") !== null, { polling: 100 });
    await select("l-same-21", claude);
    await placeButton("save", claude);
    await waitForPlace(claude, "l-same-21");
    await waitForNote(SAVED);
    await claude.evaluate(() => getSelection().removeAllRanges());
    const [item] = (await storedMarks()).items;
    assert.equal(item.n, 21);

    // From the beginning and from the end of the conversation.
    for (const from of [0, "end"]) {
      await awayFromPlace(from);
      // Seen from here the same sentence is in view in another reply. It is not marked.
      assert.deepEqual(await places(claude), []);
      await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Claude")}`);
      await waitForState("Move here");
      await placeButton("return", claude);
      await waitForNote("You are back at your place.", 20000);
      assert.deepEqual(await places(claude), ["l-same-21:exact"], `from ${from}`);
      assert.equal(await inView("l-same-21", claude, LONG), true, `from ${from}: the place is in view`);
      assert.equal(await claude.$eval("#l-same-21", (element) => element.hasAttribute("data-readela-flash")), true);
    }
  });

  await step("a search for a place stops when the reader scrolls, when the conversation changes and when Readela is turned off; the place stays saved", async () => {
    // A page that takes its time to bring rows into the document, and never
    // brings the one the place is in, so each search lasts until it is stopped.
    await awayFromPlace(0);
    await claude.evaluate(() => {
      window.readelaMountDelay = 300;
      window.readelaNeverMount = 21;
    });

    // The reader takes over with the wheel.
    await awayFromPlace(0);
    await placeButton("return", claude);
    await waitForNote("Looking for your place");
    await claude.mouse.move(700, 300);
    await claude.mouse.wheel({ deltaY: 160 });
    await waitForNote("Return stopped. Your place is still saved.", 20000);
    const where = await scrollTop(claude, LONG);
    await sleep(900);
    assert.equal(await scrollTop(claude, LONG), where, "nothing moves the conversation after the reader took over");
    assert.equal((await storedMarks()).items.length, 1);

    // The conversation changes under the search.
    await awayFromPlace(0);
    await placeButton("return", claude);
    await waitForNote("Looking for your place");
    await claude.evaluate(() => history.pushState({}, "", "/chat/readela-another-conversation"));
    await waitForNote("Return stopped. Your place is still saved.", 20000);
    assert.deepEqual(await places(claude), []);
    await claude.evaluate(() => history.pushState({}, "", "/chat/readela-long-fixture"));
    assert.equal((await storedMarks()).items.length, 1);

    // Readela is turned off during the search.
    await awayFromPlace(0);
    await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Claude")}`);
    await waitForState("Move here");
    await placeButton("return", claude);
    await waitForNote("Looking for your place");
    await onClaude((p) => press(p, "#enabled"));
    await claude.waitForFunction(() => document.querySelector("[data-readela-dir], [data-readela-mark]") === null, { polling: 100 });
    const stopped = await scrollTop(claude, LONG);
    await sleep(900);
    assert.equal(await scrollTop(claude, LONG), stopped, "nothing moves the conversation once Readela is off");
    assert.equal((await storedMarks()).items.length, 1);
    await onClaude((p) => press(p, "#enabled"));
    await claude.waitForFunction(() => document.querySelector("[data-readela-dir]") !== null, { polling: 100 });
    await claude.evaluate(() => {
      window.readelaMountDelay = 40;
      window.readelaNeverMount = undefined;
    });
  });

  await step("a search that cannot find the place ends at its limits, says so, puts the conversation back and keeps the place", async () => {
    // The response the place is in never enters the document.
    await awayFromPlace(0);
    await claude.evaluate(() => {
      window.readelaNeverMount = 21;
    });
    await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Claude")}`);
    await waitForState("Move here");
    const began = Date.now();
    await placeButton("return", claude);
    await waitForNote("Your place was not found. It is still saved.", 30000);
    const took = Date.now() - began;
    report.searchLimitMs = took;
    assert.ok(took < 34000, `the search ended after ${took} ms`);
    assert.deepEqual(await places(claude), [], "no other paragraph is marked");
    assert.equal(await scrollTop(claude, LONG), 0, "the conversation is back where the reader was");
    assert.equal((await storedMarks()).items.length, 1);
    assert.deepEqual(await buttons(), { save: "Move here", saveOff: false, returnOff: false, clearOff: false });

    // When the response can be loaded again, the same place is found.
    await claude.evaluate(() => {
      window.readelaNeverMount = undefined;
    });
    await placeButton("return", claude);
    await waitForNote("You are back at your place.", 20000);
    assert.deepEqual(await places(claude), ["l-same-21:exact"]);
    await placeButton("clear", claude);
    await waitForNote("Place removed.");
    await loadPopup(popup, popupAddress);
  });

  // -------------------------------------------------------------------------
  // The popup itself

  // -------------------------------------------------------------------------
  // Gemini: a site the reader allows, with a switch of its own like the others

  await begin("gemini");
  if (part === "gemini") {
    const gemini = await openFixture(browser, requests, GEMINI_FIXTURE_URL);
    const settle = () => sleep(400);
    const onGemini = async (action) => {
      await front(popup);
      await action(popup);
      await front(gemini);
    };
    const chooseOnGemini = (group, value) => onGemini((p) => press(p, `input[name="${group}"][value="${value}"]`));
    const switchFor = (site) => onGemini((p) => press(p, `[data-site="${site}"]`));
    const switches = () => popup.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-site]")].map((site) => [site.dataset.site, site.checked])));
    const access = () => popup.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).permissions.getAll()).origins.includes("https://gemini.google.com/*"));
    const off = () => popup.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).storage.local.get("readela.preferences"))["readela.preferences"].off);
    const released = (target) => target.waitForFunction(() => document.querySelector("[data-readela-dir], [data-readela-top], [data-readela-mark]") === null, { timeout: 8000, polling: 200 });

    await step("Gemini: until the reader allows it Readela is not there at all, and its switch is off", async () => {
      await settle();
      assert.equal(await access(), false);
      assert.deepEqual(await switches(), { chatgpt: true, claude: true, gemini: false });
      assert.deepEqual(await footprint(gemini), { marked: 0, customProperties: 0 });
      assert.equal(await tabOf("Gemini"), null, "no one answers in that tab");
    });

    await step("Gemini: once allowed its switch stays on, and a page that is loaded again is read", async () => {
      await allowGemini(name, browser, popupUrl);
      await switchFor("gemini");
      await popup.waitForFunction(() => document.querySelector("#site-note").textContent.startsWith("Readela now works in Gemini."), { polling: 200 });
      assert.deepEqual(await switches(), { chatgpt: true, claude: true, gemini: true });
      await gemini.reload({ waitUntil: "load" });
      await waitForMark(gemini, "#g-p-en-start", "rtl");
      await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Gemini")}`);
      await waitForPageNote("Working on this page");
      assert.deepEqual(await switches(), { chatgpt: true, claude: true, gemini: true });
    });

    await step("Gemini: only messages are read; mixed-direction replies, lists, quotations and the reader's own messages read correctly", async () => {
      const facts = await inspect(gemini, [
        "#g-h-fa", "#g-p-en-start", "#g-ul-fa", "#g-li-fa-1", "#g-quote", "#g-quote-p", "#g-table", "#g-user-p", "#g-p-en", "#g-ul-en", "#g-user-en",
        "#g-inline-code", "#g-pre", "#g-math", "#g-math-block", "#g-link", "#g-code",
      ]);
      for (const selector of ["#g-h-fa", "#g-p-en-start", "#g-ul-fa", "#g-li-fa-1", "#g-quote", "#g-quote-p", "#g-table", "#g-user-p"]) assert.equal(facts[selector].direction, "rtl", selector);
      for (const selector of ["#g-p-en", "#g-ul-en", "#g-user-en", "#g-inline-code", "#g-pre", "#g-math", "#g-link"]) assert.equal(facts[selector].direction, "ltr", selector);
      assert.equal(parseFloat(facts["#g-ul-fa"].paddingRight), 32, "marker room at the reading start");
      assert.equal(parseFloat(facts["#g-quote"].borderRightWidth), 4, "quotation bar at the reading start");
      assert.equal(facts["#g-pre"].mark, null);
      const outside = ["#g-row-new", "#g-row-this", "#g-row-this-title", "#g-ui-p", "#g-input", "#g-input-p", "#g-like", "#g-code-copy", "#g-export"];
      for (const [selector, fact] of Object.entries(await inspect(gemini, outside))) assert.deepEqual(fact.marks, [], selector);
      await gemini.click("#g-input");
      await gemini.keyboard.type(" abc");
      await sleep(200);
      for (const [selector, fact] of Object.entries(await inspect(gemini, ["#g-input", "#g-input-p"]))) assert.deepEqual(fact.marks, [], selector);
      const same = await gemini.evaluate((source) => {
        const original = new DOMParser().parseFromString(source, "text/html").querySelector("#g-scroller");
        const live = document.querySelector("#g-scroller");
        return [live.textContent === original.textContent, live.querySelectorAll("*").length === original.querySelectorAll("*").length];
      }, geminiSource);
      assert.deepEqual(same, [true, true], "text and elements are the site's");
      await gemini.screenshot({ path: path.join(results, `${name}-gemini-fixture.png`) });
    });

    await step("Gemini: width and size set the blocks in the middle of the region; a table keeps the room the site gives it, and a small window is never too narrow for the text", async () => {
      const measured = () =>
        gemini.evaluate(() => {
          const box = (selector) => {
            const { left, right, width } = document.querySelector(selector).getBoundingClientRect();
            return { width: Math.round(width), middle: Math.round((left + right) / 2) };
          };
          const scroller = document.querySelector("#g-scroller");
          return {
            text: box("#g-p-en-start"), list: box("#g-ul-fa"), line: box("#g-hr"), code: box("#g-code-frame-2"), table: box("#g-table-scroll"), own: box("#g-bubble"), composer: box("#g-input"),
            room: scroller.clientWidth - 24,
            sideways: scroller.scrollWidth > scroller.clientWidth,
          };
        });
      await gemini.setViewport({ width: 1500, height: 900 });
      const before = await measured();
      assert.equal(before.text.width, 708);
      const wanted = { narrow: 576, wide: 960, full: before.room - 88 };
      for (const size of ["page", "125"]) {
        await chooseOnGemini("size", size);
        await settle();
        const plain = await measured();
        assert.equal(plain.text.width, 708, `${size}: the column keeps its width`);
        assert.ok(Math.abs(plain.list.width - before.list.width) <= 8, `${size}: ${plain.list.width} against ${before.list.width}`);
        assert.equal(plain.text.middle, before.text.middle, size);
        for (const [width, expected] of Object.entries(wanted)) {
          await chooseOnGemini("width", width);
          await settle();
          const now = await measured();
          for (const block of ["text", "list", "line"]) assert.ok(Math.abs(now[block].width - expected) <= 1, `${size}, ${width}: ${block} ${now[block].width} of ${expected}`);
          assert.ok(Math.abs(now.code.width - expected) <= 1, `${size}, ${width}: code ${now.code.width}`);
          for (const block of ["text", "list", "line", "code"]) assert.ok(Math.abs(now[block].middle - before.text.middle) <= 1, `${size}, ${width}: ${block} in the middle`);
          assert.deepEqual([now.table, now.composer, now.sideways], [before.table, before.composer, false], `${size}, ${width}: the rest stays`);
          if (size === "page") await gemini.screenshot({ path: path.join(results, `${name}-gemini-width-${width}.png`) });
        }
        await gemini.setViewport({ width: 700, height: 900 });
        await settle();
        const small = await measured();
        assert.ok(small.text.width <= small.room && !small.sideways, `${size}: ${small.text.width} of ${small.room}`);
        await gemini.setViewport({ width: 1500, height: 900 });
        await chooseOnGemini("width", "page");
      }
      await chooseOnGemini("size", "page");
      await settle();
      assert.deepEqual(await measured(), before);
      await gemini.setViewport({ width: 1100, height: 900 });
    });

    await step("Gemini: Paper and Night colour the replies only", async () => {
      for (const scheme of schemes) {
        if (input) await gemini.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
        await sleep(100);
        await checkReadingThemes({ name, page: gemini, choose: chooseOnGemini, scheme, parts: GEMINI_PARTS, report });
        // The space a code block's frame leaves beside it, and an equation on
        // a line of its own, are the reply's: no strip of the site's ground.
        await chooseOnGemini("theme", "paper");
        await gemini.waitForFunction(() => document.querySelector("#g-md-fa").hasAttribute("data-readela-sheet"));
        assert.deepEqual(await gemini.evaluate(() => ["#g-code-frame-2", "#g-math-block"].map((selector) => document.querySelector(selector).getAttribute("data-readela-island"))), [null, null]);
        await chooseOnGemini("theme", "page");
      }
      if (input) await gemini.emulateMediaFeatures([]);
    });

    await step("Gemini: a place is saved, shown in the site's list, seen in a narrow window too, and found again after a reload", async () => {
      await select("g-p-last", gemini);
      await placeButton("save", gemini);
      await waitForNote(SAVED);
      await waitForPlace(gemini, "g-p-last");
      const [item] = (await storedMarks()).items;
      assert.match(item.m, /^[0-9a-f]{16}$/, "the turn is known by its id");
      assert.doesNotMatch(JSON.stringify(item), /a1b2c3d4|5f60718a|React/);
      const rows = () => gemini.evaluate(() => [...document.querySelectorAll("[data-readela-saved]")].map((link) => link.id));
      assert.deepEqual(await rows(), ["g-row-this"]);
      const drawn = await gemini.evaluate(() => {
        const link = document.querySelector("#g-row-this");
        const mark = getComputedStyle(link, "::after");
        const range = document.createRange();
        range.selectNodeContents(document.querySelector("#g-row-this-title"));
        const frame = link.getBoundingClientRect();
        return [parseFloat(mark.width), parseFloat(mark.height), frame.left + parseFloat(mark.left) + parseFloat(mark.width) <= range.getBoundingClientRect().left + 0.5];
      });
      assert.deepEqual(drawn, [8, 14, true], "clear of the row's text");
      // Where the text begins 24px in from the edge of the region the ribbon
      // stands in that space, not outside what is seen.
      const ribbon = () =>
        gemini.evaluate(() => {
          const block = document.querySelector("[data-readela-mark]");
          const mark = getComputedStyle(block, "::before");
          const box = block.getBoundingClientRect();
          const region = document.querySelector("#g-scroller").getBoundingClientRect();
          const right = box.right - parseFloat(mark.right);
          return { seen: right <= region.right && right - parseFloat(mark.width) >= box.right - parseFloat(getComputedStyle(block).paddingRight), outside: right > box.right };
        });
      assert.equal((await ribbon()).outside, true, "beside the text where there is room");
      await gemini.setViewport({ width: 700, height: 900 });
      await settle();
      assert.deepEqual(await ribbon(), { seen: true, outside: false });
      await gemini.screenshot({ path: path.join(results, `${name}-gemini-place-small.png`) });
      await gemini.setViewport({ width: 1100, height: 500 });
      await gemini.reload({ waitUntil: "load" });
      await waitForPlace(gemini, "g-p-last");
      await gemini.evaluate(() => getSelection().removeAllRanges());
      await scrollTo("start", gemini, "#g-scroller");
      await placeButton("return", gemini);
      await waitForNote("You are back at your place.");
      assert.equal(await inView("g-p-last", gemini, "#g-scroller"), true);
      await placeButton("clear", gemini);
      await waitForNote("Place removed.");
      await waitForNoPlace(gemini);
      assert.deepEqual(await rows(), []);
      await gemini.setViewport({ width: 1100, height: 900 });
    });

    await step("each site has a switch of its own: off, its pages are the site's again at once and the others stay as they are; the choice is kept", async () => {
      await waitForMark(page, "#p-en-start", "rtl");
      await waitForMark(claude, "#c-p-en-start", "rtl");
      await switchFor("claude");
      await released(claude);
      assert.deepEqual(await footprint(claude), { marked: 0, customProperties: 0 });
      assert.deepEqual(await off(), ["claude"]);
      await switchFor("chatgpt");
      await released(page);
      assert.deepEqual(await off(), ["chatgpt", "claude"]);
      assert.equal(await gemini.$eval("#g-p-en-start", (element) => element.getAttribute("data-readela-dir")), "rtl", "Gemini stays as it is");
      // The popup of a tab whose site is off says so, and offers no place there.
      await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Claude")}`);
      await waitForPageNote("Off in Claude");
      assert.deepEqual(await popup.evaluate(() => ["#card", "#place"].map((selector) => document.querySelector(selector).getClientRects().length)), [0, 0]);
      assert.deepEqual(await switches(), { chatgpt: false, claude: false, gemini: true });
      await claude.reload({ waitUntil: "load" });
      await settle();
      assert.deepEqual(await footprint(claude), { marked: 0, customProperties: 0 }, "off after a reload as well");
      await switchFor("claude");
      await switchFor("chatgpt");
      await waitForMark(claude, "#c-p-en-start", "rtl");
      await waitForMark(page, "#p-en-start", "rtl");
      await waitForPageNote("Working on this page");
      assert.deepEqual(await off(), []);
    });

    await step("Gemini: access taken back in the browser's own settings lets go of the open page; the first page turns Gemini on again", async () => {
      await allowGemini(name, browser, popupUrl, false);
      await released(gemini);
      assert.deepEqual(await footprint(gemini), { marked: 0, customProperties: 0 });
      assert.deepEqual(await off(), ["gemini"]);
      assert.equal(await access(), false);

      // Access alone does not turn the switch on: the reader does, here on the first page.
      await allowGemini(name, browser, popupUrl);
      const first = await browser.newPage();
      await first.goto(new URL("../welcome/welcome.html", popupUrl).href, { waitUntil: "domcontentloaded", timeout: 5000 }).catch(() => {});
      await first.waitForFunction(() => document.querySelector("#gemini-allow")?.hidden === false, { timeout: 8000, polling: 200 });
      await front(first);
      await press(first, "#gemini-allow");
      await first.waitForFunction(() => document.querySelector("#gemini-link").hidden === false && document.querySelector("#gemini-allow").hidden, { timeout: 8000, polling: 200 });
      assert.deepEqual(await off(), []);
      await first.close();
      await front(gemini);
      await waitForMark(gemini, "#g-p-en-start", "rtl");
      await loadPopup(popup, `${popupUrl}?tab=${await tabOf("Gemini")}`);
      assert.deepEqual(await switches(), { chatgpt: true, claude: true, gemini: true });
    });

    await step("Gemini switched off: the open page is the site's again at once, and the access is given back", async () => {
      await switchFor("gemini");
      await released(gemini);
      assert.deepEqual(await footprint(gemini), { marked: 0, customProperties: 0 });
      await popup.waitForFunction(async () => !(await (globalThis.browser ?? globalThis.chrome).permissions.getAll()).origins.includes("https://gemini.google.com/*"), { timeout: 8000, polling: 200 });
      assert.deepEqual(await off(), ["gemini"]);
      await gemini.reload({ waitUntil: "load" });
      await settle();
      assert.equal(await tabOf("Gemini"), null, "Readela is not there any more");
      assert.deepEqual(await switches(), { chatgpt: true, claude: true, gemini: false });
    });
    await gemini.close();
  }

  await begin("popup");
  await step("popup: a selected choice, the keyboard focus and the off state are told apart, and not by colour alone", async () => {
    await front(ui);
    if (input) await loadPopup(popup, popupAddress);
    await ui.setViewport({ width: 360, height: 640 });
    await ui.$eval('input[name="size"][value="125"]', (element) => element.click());

    // Selection, on a choice that does not have the keyboard.
    const choice = (selector) =>
      ui.evaluate((s) => {
        const control = document.querySelector(s);
        const label = getComputedStyle(control.closest("label"));
        const ring = getComputedStyle(control);
        return {
          background: label.backgroundColor,
          weight: Number(label.fontWeight),
          colour: label.color,
          shadow: label.boxShadow,
          ring: `${ring.outlineStyle} ${parseFloat(ring.outlineWidth)}`,
        };
      }, selector);
    await ui.evaluate(() => document.activeElement?.blur());
    const selected = await choice('input[name="size"]:checked');
    const plain = await choice('input[name="size"]:not(:checked)');
    assert.notEqual(selected.background, plain.background, "selected: its own fill");
    assert.ok(selected.weight >= 600 && plain.weight <= 500, `selected: heavier text (${selected.weight} against ${plain.weight})`);
    assert.equal(selected.ring.split(" ")[0], "none", "selection alone shows no focus ring");
    // Original, where it is chosen, is a quiet key with a line around it: a
    // change of the page's looks is what takes a colour.
    const original = await choice('input[name="theme"]:checked');
    assert.notEqual(original.background, selected.background);
    assert.notEqual(original.shadow, "none");

    // The look that is on has a ring around it and heavier words.
    const look = (which) =>
      ui.evaluate((name) => {
        const button = document.querySelector(`[data-look="${name}"]`);
        return { weight: Number(getComputedStyle(button).fontWeight), ring: getComputedStyle(button.querySelector(".swatch")).outlineStyle };
      }, which);
    await ui.$eval('[data-look="night"]', (element) => element.click());
    assert.deepEqual([await look("night"), await look("paper")], [{ weight: 700, ring: "solid" }, { weight: 500, ring: "none" }]);

    // Focus, reached with the keyboard: a ring, and selection looks the same with it.
    const toTheme = async () => {
      await ui.focus("#undo");
      await ui.keyboard.press("Tab");
      assert.equal(await ui.evaluate(() => document.activeElement.name), "theme");
    };
    await toTheme();
    assert.equal((await choice('input[name="theme"]:checked')).ring, "solid 3");
    await ui.screenshot({ path: path.join(results, `${name}-popup-focus.png`) });

    // Off: the switch, a grey mark, and one plain sentence. Nothing else.
    await ui.$eval("#enabled", (element) => element.click());
    await waitUntilShown(ui, "#off-note");
    assert.deepEqual(
      await ui.evaluate(() => ({
        note: document.querySelector("#state-note").textContent,
        said: document.querySelector("#off-note").textContent,
        shown: ["#settings", "#place", "#card"].filter((selector) => document.querySelector(selector).getClientRects().length > 0),
      })),
      { note: "Off", said: "The page is exactly as the site made it. Your look and your saved places are kept.", shown: [] },
    );
    await ui.screenshot({ path: path.join(results, `${name}-popup-off.png`) });
    await ui.$eval("#enabled", (element) => element.click());
    await waitUntilShown(ui, "#rows");
    await ui.$eval('[data-look="original"]', (element) => element.click());

    if (input) {
      // Forced colours: selection is the system's highlight, and the focus
      // ring is still there beside it.
      const session = await ui.createCDPSession();
      await session.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
      assert.equal(await ui.evaluate(() => matchMedia("(forced-colors: active)").matches), true);
      await ui.evaluate(() => document.activeElement?.blur());
      const forcedSelected = await choice('input[name="size"]:checked');
      const forcedPlain = await choice('input[name="size"]:not(:checked)');
      assert.notEqual(forcedSelected.background, forcedPlain.background, "forced colours: selected fill");
      assert.notEqual(forcedSelected.colour, forcedPlain.colour, "forced colours: selected text");
      assert.ok(contrast(rgb(forcedSelected.colour), rgb(forcedSelected.background)) >= 4.5, "forced colours: selected text contrast");
      await toTheme();
      assert.equal((await choice('input[name="theme"]:checked')).ring, "solid 3", "forced colours: focus ring");
      await ui.screenshot({ path: path.join(results, `${name}-popup-forced-colours.png`) });
      await session.send("Emulation.setEmulatedMedia", { features: [] });
      await session.detach();
      report.forcedColours = "checked in the installed popup with the forced-colours media feature emulated";
    } else {
      report.forcedColours = "not checked in this browser: the automation protocol cannot switch it";
    }
    // The popup asked for nothing outside the extension, opening or in use.
    assert.deepEqual(popupRequests.filter((url) => !EXTENSION_FILE.test(url) && !url.startsWith("data:")), []);
    await front(page);
  });

  await step("popup: shown whole at its own size, closed, with Adjust open and in Help; it wears the chosen appearance, everything is readable and nothing is cut off, in little room too", async () => {
    await front(ui);
    // A browser gives a popup at most 800 by 600.
    await ui.setViewport({ width: 800, height: 600 });
    if (input) await loadPopup(popup, popupAddress);
    await waitUntilShown(ui, "#place-save");
    const pick = (selector) => ui.$eval(selector, (element) => element.click());
    const open = async (adjusted) => {
      if ((await ui.$eval("#rows", (element) => element.hidden)) === adjusted) await pick("#adjust");
    };
    const measure = () =>
      ui.evaluate(() => {
        const main = [...document.querySelectorAll("main")].find((element) => !element.hidden);
        const edge = main.getBoundingClientRect();
        const parts = [...main.querySelectorAll("*")].filter((element) => element.getClientRects().length > 0 && !element.matches("input, .sample, .sample *, svg *"));
        const label = (element) => element.id || element.className || element.textContent.trim().slice(0, 20) || element.tagName;
        const luminance = (colour) => {
          const [r, g, b] = colour.match(/[\d.]+/g).slice(0, 3).map((value) => {
            const channel = Number(value) / 255;
            return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const contrast = (element) => {
          let background = "rgba(0, 0, 0, 0)";
          for (let node = element; node && /rgba\(0, 0, 0, 0\)|transparent/.test(background); node = node.parentElement) background = getComputedStyle(node).backgroundColor;
          const [first, second] = [luminance(getComputedStyle(element).color), luminance(background)].sort((a, b) => b - a);
          return (first + 0.05) / (second + 0.05);
        };
        // Whatever shows words of its own, or a drawing in the colour of its words.
        const words = parts.filter((element) => element.localName === "svg" ? !element.matches(".logo") : [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== ""));
        return {
          width: Math.round(document.body.getBoundingClientRect().width),
          height: Math.ceil(edge.height),
          scrolls: document.documentElement.scrollHeight > innerHeight,
          sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          cut: parts.filter((element) => getComputedStyle(element).display !== "inline" && element.scrollWidth > element.clientWidth + 1).map(label),
          outside: parts.filter((element) => element.getBoundingClientRect().right > edge.right + 0.5 || element.getBoundingClientRect().left < edge.left - 0.5).map(label),
          faint: words.filter((element) => contrast(element) < 5).map((element) => `${label(element)} ${contrast(element).toFixed(2)}`),
          theme: document.documentElement.getAttribute("data-theme"),
          background: getComputedStyle(document.body).backgroundColor,
          // A row of settings: its name at the start, its choices at the end on one level, in one line of a kind down the rows.
          rows: [...main.querySelectorAll(".row")].filter((row) => row.getClientRects().length > 0).map((row) => {
            const name = row.querySelector(".row-name").getBoundingClientRect();
            const cells = row.querySelector(".cells").getBoundingClientRect();
            return name.height < 20 && cells.left >= name.right - 1 && Math.abs((name.top + name.bottom) / 2 - (cells.top + cells.bottom) / 2) < 2 ? Math.round(cells.left) : "askew";
          }),
        };
      });
    const whole = (facts, limit, what) => {
      assert.ok(facts.height <= limit, `${what}: ${facts.height} pixels tall`);
      const { scrolls, sideways, cut, outside, faint } = facts;
      assert.deepEqual({ scrolls, sideways, cut, outside, faint }, { scrolls: false, sideways: false, cut: [], outside: [], faint: [] }, what);
    };
    const views = async (what, background) => {
      await open(false);
      const closed = await measure();
      assert.deepEqual({ width: closed.width, background: closed.background }, { width: 360, background }, what);
      whole(closed, 360, `${what}, closed`);
      await ui.screenshot({ path: path.join(results, `${name}-popup-${what}.png`) });
      await open(true);
      const adjusted = await measure();
      whole(adjusted, 590, `${what}, Adjust open`);
      assert.equal(adjusted.rows.length, 6);
      assert.equal(new Set(adjusted.rows).size, 1, `${what}: ${adjusted.rows}`);
      await ui.screenshot({ path: path.join(results, `${name}-popup-${what}-adjust.png`) });
      await pick("#help-open");
      whole(await measure(), 590, `${what}, Help`);
      await ui.screenshot({ path: path.join(results, `${name}-popup-${what}-help.png`) });
      await pick("#help-close");
    };

    // The popup wears Paper, Night, or for the others the browser's own scheme.
    const PALETTES = { paper: "rgb(251, 248, 242)", night: "rgb(26, 24, 22)" };
    for (const [look, background] of Object.entries(PALETTES)) {
      await pick(`[data-look="${look}"]`);
      await views(look, background);
    }
    await pick('[data-look="comfort"]');
    if (input) {
      for (const [scheme, background] of [["dark", "rgb(31, 34, 38)"], ["light", "rgb(255, 255, 255)"]]) {
        await ui.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
        await views(`comfort-${scheme}`, background);
        // Paper and Night are themselves whatever the browser is set to.
        await pick('[data-look="night"]');
        assert.equal((await measure()).background, PALETTES.night);
        await pick('[data-look="paper"]');
        assert.equal((await measure()).background, PALETTES.paper);
        await pick('[data-look="comfort"]');
      }
      await ui.emulateMediaFeatures([]);
    } else await views("comfort-light", "rgb(255, 255, 255)");

    // A change the browser does not store: said with the settings, as a
    // warning with a sign of its own, and not claimed as done.
    const warned = (selector) =>
      ui.evaluate((s) => {
        const element = document.querySelector(s);
        const sign = getComputedStyle(element, "::before");
        return { text: element.textContent, warning: element.dataset.kind === "warning", sign: sign.content !== "none" && parseFloat(sign.width) > 0 };
      }, selector);
    const refusal = await ui.evaluate(() => {
      const area = (globalThis.browser ?? globalThis.chrome).storage.local;
      globalThis.readelaSet = area.set;
      area.set = () => Promise.reject(new Error("refused"));
      return area.set !== globalThis.readelaSet;
    });
    if (refusal) {
      await pick('input[name="size"][value="140"]');
      await ui.waitForFunction(() => document.querySelector("#status").textContent !== "", { polling: 100 });
      assert.deepEqual(await warned("#status"), { text: "Could not save your changes.", warning: true, sign: true });
      whole(await measure(), 600, "after a change that was not stored");
      await ui.screenshot({ path: path.join(results, `${name}-popup-not-stored.png`) });
      // Said also when it was Readela itself that was to be turned off.
      await pick("#enabled");
      await ui.waitForFunction(() => document.documentElement.hasAttribute("data-off"), { polling: 100 });
      assert.equal(await ui.$eval("#status", (element) => element.textContent !== "" && element.getClientRects().length > 0), true, "a refused change is said while the popup shows Off");
      await pick("#enabled");
      await ui.evaluate(() => {
        (globalThis.browser ?? globalThis.chrome).storage.local.set = globalThis.readelaSet;
      });
      await pick('input[name="size"][value="125"]');
      await ui.waitForFunction(() => document.querySelector("#status").textContent === "", { polling: 100 });
      report.popupRefusedWrite = "a refused write of the settings was shown in the popup";
    } else {
      report.popupRefusedWrite = "not run: this browser does not let the test stand in for its storage";
    }

    // The longest thing said about a place, put there as words: no page is asked for it here.
    await open(false);
    await ui.evaluate(() => {
      const note = document.querySelector("#place-note");
      note.textContent = "All 1000 places are in use. Open a conversation that has one and remove it there first.";
      note.dataset.kind = "warning";
    });
    whole(await measure(), 400, "with the longest message");
    await ui.screenshot({ path: path.join(results, `${name}-popup-limit.png`) });

    // In less room than it asks for: beside a scrollbar the rows are as they
    // were; narrower, a name stands over its choices. Nothing is cut off,
    // nothing scrolls sideways and the last thing in it can be reached.
    await open(true);
    for (const room of [345, 320]) {
      await ui.setViewport({ width: room, height: 480 });
      const { width, sideways, cut, outside } = await measure();
      assert.deepEqual({ width, sideways, cut, outside }, { width: room, sideways: false, cut: [], outside: [] }, `in ${room} pixels`);
      assert.equal(
        await ui.evaluate(() => {
          const scrolling = document.scrollingElement;
          scrolling.scrollTop = scrolling.scrollHeight;
          const last = document.querySelector("#place-save").getBoundingClientRect();
          const reached = last.top >= 0 && last.bottom <= innerHeight;
          scrolling.scrollTop = 0;
          return reached;
        }),
        true,
        `the end is reached in ${room} pixels`,
      );
    }

    await pick('[data-look="original"]');
    await ui.setViewport({ width: 360, height: 640 });
    await front(page);
  });

  if (input) {
    await step("popup under a finger: everything to press is at least 44 pixels high, and the popup takes the width it is given", async () => {
      await front(ui);
      await ui.setViewport({ width: 412, height: 800, hasTouch: true, isMobile: true });
      await loadPopup(popup, popupAddress);
      await waitUntilShown(ui, "#place-save");
      const facts = await ui.evaluate(() => {
        const small = [...document.querySelectorAll("button, .cells, a")]
          .filter((element) => element.getClientRects().length > 0)
          .map((element) => [element.id || element.dataset.look || element.className, Math.round(element.getBoundingClientRect().height)])
          .filter(([, height]) => height < 44);
        return { coarse: matchMedia("(pointer: coarse)").matches, small, width: Math.round(document.body.getBoundingClientRect().width), sideways: document.documentElement.scrollWidth > innerWidth };
      });
      assert.deepEqual(facts, { coarse: true, small: [], width: 412, sideways: false });
      await ui.screenshot({ path: path.join(results, `${name}-popup-touch.png`) });
      await ui.setViewport({ width: 360, height: 640 });
      await loadPopup(popup, popupAddress);
      await front(page);
    });
  }

  // The popup as the browser itself opens it from the toolbar. Chrome lets
  // the extension ask for that; Firefox opens it for the reader's own click
  // only, so there the popup's files are judged as a page, above.
  if (name !== "firefox") {
    await step("the popup the browser opens from the toolbar is as wide as its content and shows it whole, with nothing to scroll, whatever is open in it", async () => {
      await front(page);
      const worker = await (await browser.waitForTarget((target) => target.type() === "service_worker", { timeout: 10000 })).worker();
      assert.equal(await worker.evaluate(() => chrome.action.openPopup().then(() => "opened", (error) => error.message)), "opened");
      const target = await browser.waitForTarget((one) => one.type() === "page" && new URL(one.url()).pathname === "/popup/popup.html" && new URL(one.url()).search === "", { timeout: 10000 });
      const opened = await target.asPage();
      await waitUntilShown(opened, "#place-save");
      await settlePopupFont(opened);
      const room = () =>
        opened.evaluate(() => ({
          room: innerWidth,
          content: Math.round(document.body.getBoundingClientRect().width),
          height: innerHeight,
          scrolls: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth,
        }));
      const heights = [];
      for (const button of [null, "#adjust", "#help-open"]) {
        if (button !== null) await opened.$eval(button, (element) => element.click());
        await sleep(400);
        const { height, ...facts } = await room();
        assert.deepEqual(facts, { room: 360, content: 360, scrolls: false }, button ?? "as it opens");
        heights.push(height);
      }
      await opened.close().catch(() => {});
      assert.ok(heights[0] <= 360, `the opened popup is ${heights[0]} pixels tall`);
      report.popupOpened = `360 by ${heights.join(", ")} (closed, Adjust, Help), opened by the browser as a popup`;
      await front(page);
    });
  } else {
    report.popupOpened = "not run: this browser opens its popup for the reader's own click only";
  }

  for (const scheme of schemes) {
    await step(`${scheme} theme: popup contrast and 320px fit; Paper and Night at 10:1 on the reading surface only`, () =>
      checkTheme({ name, ui, page, scheme, emulate: input, report, choose }),
    );
  }

  await begin("idle");
  if (name !== "firefox") {
    // What the content script runs is read from a trace of the page's own
    // process: every call into a file of the extension's is recorded there.
    await step("a settled page runs no code of the extension's at all, in view or out of it, on or off; a change of address is heard from the browser", async () => {
      const extensionId = new URL(popupUrl).host;
      const callsIn = async (ms) => {
        await page.tracing.start({ categories: ["-*", "devtools.timeline", "disabled-by-default-devtools.timeline"] });
        await sleep(ms);
        const { traceEvents } = JSON.parse(Buffer.from(await page.tracing.stop()).toString("utf8"));
        const frame = traceEvents
          .find((event) => event.name === "TracingStartedInBrowser")
          ?.args?.data?.frames?.find((entry) => (entry.url ?? "").startsWith("https://chatgpt.com/"));
        assert.ok(frame, "the trace names the process of the page");
        const calls = traceEvents.filter(
          (event) =>
            event.pid === frame.processId &&
            event.ph === "X" &&
            (event.name === "FunctionCall" || event.name === "EvaluateScript") &&
            (event.args?.data?.url ?? "").startsWith(`chrome-extension://${extensionId}/`),
        );
        return { count: calls.length, ms: calls.reduce((sum, event) => sum + (event.dur ?? 0), 0) / 1000 };
      };
      const store = (preferences) =>
        popup.evaluate(async (values) => {
          const extension = globalThis.browser ?? globalThis.chrome;
          await extension.storage.local.set({ "readela.preferences": { version: 2, enabled: true, direction: "auto", theme: "page", font: "page", size: "page", spacing: "page", width: "page", off: [], ...values } });
        }, preferences);
      assert.deepEqual((await storedMarks())?.items ?? [], [], "no bookmark is stored");

      // On, with the defaults: the page is in view and has settled. This
      // browser reports a change of address itself, so nothing is polled.
      await store({});
      await front(page);
      await waitForMark(page, "#p-en-start", "rtl");
      assert.equal(await page.evaluate(() => typeof window.navigation?.addEventListener), "function");
      await sleep(6000);
      const settled = await callsIn(4000);
      assert.deepEqual(settled, { count: 0, ms: 0 }, "no call on a settled page in view");
      report.idleCalls = settled;
      // A change of address with no change to the document is heard at once,
      // looked at on a few beats, and then nothing runs again.
      const moving = callsIn(1500);
      await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture-2"));
      assert.ok((await moving).count >= 1, "the change of address was heard");
      await page.evaluate(() => history.pushState({}, "", "/c/readela-fixture"));
      await sleep(6000);
      assert.deepEqual(await callsIn(3000), { count: 0, ms: 0 }, "and nothing runs once it has been looked at");

      // The same page out of view: nothing at all.
      await front(popup);
      await page.waitForFunction(() => document.visibilityState === "hidden", { polling: 100 });
      await sleep(300);
      assert.deepEqual(await callsIn(3000), { count: 0, ms: 0 }, "no call while the page is out of view");
      await front(page);
      await page.waitForFunction(() => document.visibilityState === "visible", { polling: 100 });

      // Every aspect Original and nothing bookmarked: nothing to keep current.
      await store({ direction: "page" });
      await page.waitForFunction(() => document.querySelector("[data-readela-dir]") === null, { polling: 100 });
      await sleep(400);
      assert.deepEqual(await callsIn(3000), { count: 0, ms: 0 }, "no call with nothing to keep current");

      // Off: nothing.
      await store({ enabled: false });
      await sleep(600);
      assert.deepEqual(await callsIn(3000), { count: 0, ms: 0 }, "no call while Readela is off");
      // Changes to the page while off start nothing either.
      const during = callsIn(2500);
      await page.evaluate(async () => {
        for (let index = 0; index < 20; index += 1) {
          const paragraph = document.createElement("p");
          paragraph.textContent = "متن تازه";
          paragraph.className = "readela-off-probe";
          document.querySelector("#p-en-start").after(paragraph);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        for (const paragraph of document.querySelectorAll(".readela-off-probe")) paragraph.remove();
      });
      assert.deepEqual(await during, { count: 0, ms: 0 }, "no call for changes to the page while off");

      await store({});
      await waitForMark(page, "#p-en-start", "rtl");
    });
  }

  belongs = null;
  await step("the extension makes no network request", async () => {
    // Inline data: resources never reach the network and are not counted.
    const unexpected = requests.filter((url) => !(url in FIXTURES) && !url.startsWith("data:") && !EXTENSION_FILE.test(url));
    assert.deepEqual(unexpected, [], "every request seen on the fixture pages is a fixture document itself");
    // The only file a page takes from the extension is the packaged font.
    for (const url of requests.filter((entry) => EXTENSION_FILE.test(entry))) {
      assert.match(url, /\/fonts\/(?:Vazirmatn-NL-wght|InterVariable|InterVariable-Italic)\.woff2$/, url);
    }
    assert.ok([FIXTURE_URL, CLAUDE_FIXTURE_URL, ...PARTS[part].opens].every((address) => requests.includes(address)));
    const stored = await popup.evaluate(async () => {
      const api = globalThis.browser ?? globalThis.chrome;
      return api.storage.local.get(null);
    });
    const { bookmarks } = PARTS[part];
    if (!bookmarks) assert.equal(stored["readela.marks"], undefined, "no bookmark was made and none is stored");
    assert.deepEqual(
      Object.keys(stored).filter((key) => key !== "readela.preferences"),
      bookmarks ? ["readela.marks"] : [],
      "only preferences and saved places are stored",
    );
    // A part that changes no setting leaves the defaults, which are not stored.
    if (stored["readela.preferences"] !== undefined) {
      assert.deepEqual(Object.keys(stored["readela.preferences"]).sort(), [
        "direction", "enabled", "font", "off", "size", "spacing", "theme", "version", "width",
      ]);
    }
    if (bookmarks) assert.deepEqual(stored["readela.marks"], { version: 2, items: [] });
  });

  report.fixtureRequests = [...new Set(requests)].map((url) => (url.startsWith("data:") ? `${url.slice(0, 24)}…` : url));
  if (ui !== popup) await ui.close();
  await claude.close();
  await page.close();
  await popup.close();
  return steps;
}

// ---------------------------------------------------------------------------
// Live start page (signed out, nothing sent)

async function runLive(name, browser, address, label) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  const requests = [];
  page.on("request", (request) => {
    let initiator;
    try {
      initiator = JSON.stringify(request.initiator?.() ?? null);
    } catch {
      initiator = null;
    }
    requests.push({ url: request.url(), initiator });
  });
  const outcome = { url: address };
  try {
    await page.goto(address, { waitUntil: "domcontentloaded", timeout: 45000 });
    await sleep(8000);
    Object.assign(
      outcome,
      await page.evaluate(() => {
        const editable = [...document.querySelectorAll('textarea, input, [contenteditable]:not([contenteditable="false"])')];
        const marked = [...document.querySelectorAll("[data-readela-dir]")];
        return {
          finalUrl: location.href,
          title: document.title,
          hasMain: document.querySelector("main") !== null,
          // The text size was set to 110% beforehand; the root mark shows that
          // the content script ran here and read the stored preferences.
          contentScriptRan: document.documentElement.getAttribute("data-readela-size") === "110",
          editableFields: editable.length,
          editableTouched: editable.filter(
            (element) =>
              element.closest("[data-readela-dir], [data-readela-top]") !== null ||
              element.querySelector("[data-readela-dir]") !== null,
          ).length,
          markedBlocks: marked.length,
          markedSample: marked.slice(0, 5).map((element) => `${element.tagName.toLowerCase()}:${element.getAttribute("data-readela-dir")}`),
        };
      }),
    );
    outcome.botCheck = /just a moment|verify you are human|attention required/i.test(outcome.title ?? "");
    await page.screenshot({ path: path.join(results, `${name}-live-${label}.png`) });
  } catch (error) {
    outcome.error = String(error?.message ?? error).split("\n")[0];
  }
  const hosts = {};
  for (const { url } of requests) {
    try {
      const host = new URL(url).host || url.split(":")[0];
      hosts[host] = (hosts[host] ?? 0) + 1;
    } catch {
      hosts.other = (hosts.other ?? 0) + 1;
    }
  }
  outcome.pageRequestCount = requests.length;
  outcome.pageRequestHosts = hosts;
  outcome.requestsInitiatedByExtension = requests
    .filter(({ url, initiator }) => /^(chrome|moz)-extension:/.test(url) || /(chrome|moz)-extension:/.test(initiator ?? ""))
    .map(({ url }) => url);
  await page.close();
  return outcome;
}

// ---------------------------------------------------------------------------
// A saved place across a restart of the browser
//
// The browser is started twice on one profile directory made for this check
// and removed after it. The place is saved in the first run and found in the
// second, from what the browser itself kept in the extension's local storage.

// A reader who installs Readela with a conversation already open: the page
// Readela opens once, a look picked on it, and the open tab, which does not
// run Readela until it is reloaded.
async function checkInstall(name) {
  let page = null;
  const { browser, popupUrl, input, welcome } = await start(name, "light", undefined, async (fresh) => {
    page = await openFixture(fresh, []);
  });
  try {
    assert.ok(welcome !== null, "the first page opened by itself");
    await welcome.waitForFunction(() => document.querySelector('[data-look="original"]')?.getAttribute("aria-pressed") === "true", { polling: 200 });
    // Firefox's protocol neither sizes nor pictures a page of the extension
    // that the browser opened.
    if (input) await welcome.setViewport({ width: 1280, height: 800 });
    await front(welcome);
    if (input) await welcome.click('[data-look="night"]');
    else await welcome.$eval('[data-look="night"]', (element) => element.click());
    await welcome.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "night" && document.querySelector('[data-look="night"]').getAttribute("aria-pressed") === "true", { polling: 100 });
    for (const [width, height] of input ? [[1280, 800], [390, 800]] : []) {
      await welcome.setViewport({ width, height });
      assert.equal(await welcome.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `nothing is cut off in ${width} pixels`);
      await welcome.screenshot({ path: path.join(results, `${name}-welcome-${width}.png`), fullPage: true });
    }
    await welcome.close();
    // Firefox starts Readela in the tabs that are open; Chrome does not.
    const runs = name === "firefox";
    if (runs) await waitForMark(page, "#p-en-start", "rtl");
    else assert.equal(await page.evaluate(() => document.querySelector("[data-readela-dir]") === null), true, "the open tab does not run Readela yet");

    const popup = await browser.newPage();
    await popup.setViewport({ width: 360, height: 640 });
    await loadPopup(popup, popupUrl, { adjust: false });
    // The other tab: the only one beside the popup's own that has an address of a page.
    const tabs = await popup.evaluate(async () => {
      const { tabs } = globalThis.browser ?? globalThis.chrome;
      const own = (await tabs.getCurrent()).id;
      return (await tabs.query({})).map((tab) => tab.id).filter((id) => id !== own);
    });
    await popup.evaluate(() => (globalThis.browser ?? globalThis.chrome).storage.local.get("readela.preferences")).then((stored) =>
      assert.equal(stored["readela.preferences"].theme, "night", "the look that was picked is stored"),
    );
    let reached = false;
    for (const tab of tabs) {
      await loadPopup(popup, `${popupUrl}?tab=${tab}`, { adjust: false });
      if (!runs) {
        await waitUntilShown(popup, "#card");
        assert.equal(await popup.$eval("#card-title", (element) => element.textContent), "Open a conversation to start");
        await popup.$eval("#reload", (element) => element.click());
      }
      reached = await popup
        .waitForFunction(() => document.querySelector("#state-note").textContent === "Working on this page", { timeout: runs ? 3000 : 8000, polling: 200 })
        .then(() => true, () => false);
      if (reached) break;
    }
    assert.equal(reached, true, "the popup says that Readela works on the page");
    await front(page);
    await page.waitForFunction(() => document.documentElement.getAttribute("data-readela-theme") === "night");
    await waitForMark(page, "#p-en-start", "rtl");
    // Once only: nothing opens again.
    assert.equal((await browser.pages()).some((entry) => entry.url().endsWith("/welcome/welcome.html")), false);
  } finally {
    await browser.close();
  }
}

async function checkRestart(name) {
  const profile = mkdtempSync(path.join(os.tmpdir(), `readela-${name}-restart-`));
  let browser = null;
  const session = async () => {
    const started = await start(name, "light", profile);
    browser = started.browser;
    await started.welcome?.close();
    const page = await openFixture(browser, []);
    await waitForMark(page, "#p-en-start", "rtl");
    const popup = await openPopup(browser, started.popupUrl);
    const tab = await popup.evaluate(async () => {
      const extension = globalThis.browser ?? globalThis.chrome;
      for (const candidate of await extension.tabs.query({})) {
        try {
          if ((await extension.tabs.sendMessage(candidate.id, { readelaMark: "status" }))?.site === "ChatGPT") return candidate.id;
        } catch {
          // Not a page this extension runs on.
        }
      }
      return null;
    });
    await loadPopup(popup, `${started.popupUrl}?tab=${tab}`);
    await waitUntilShown(popup, "#place-save");
    const click = async (button) => {
      await popup.$eval(`#place-${button}`, (element) => element.click());
      await front(page);
    };
    const note = (text) =>
      popup.waitForFunction((t) => document.querySelector("#place-note").textContent.startsWith(t), { timeout: 15000, polling: 200 }, text);
    const stored = () =>
      popup.evaluate(async () => {
        const extension = globalThis.browser ?? globalThis.chrome;
        return (await extension.storage.local.get("readela.marks"))["readela.marks"] ?? null;
      });
    return { page, popup, click, note, stored };
  };

  try {
    const first = await session();
    assert.deepEqual((await first.stored())?.items ?? [], [], "the profile starts with no saved place");
    await first.page.evaluate(() => {
      const paragraph = document.querySelector("#p-twin-again");
      paragraph.scrollIntoView({ block: "center" });
      getSelection().selectAllChildren(paragraph);
    });
    await first.click("save");
    await first.note("Place saved.");
    const saved = await first.stored();
    assert.equal(saved.items.length, 1);
    await browser.close();
    browser = null;

    const second = await session();
    assert.deepEqual(await second.stored(), saved, "the browser kept the place over the restart");
    await second.page.waitForFunction(
      () => document.querySelector("#p-twin-again")?.getAttribute("data-readela-mark") === "exact" && document.querySelectorAll("[data-readela-mark]").length === 1,
      { timeout: 8000, polling: 200 },
    );
    await second.popup.waitForFunction(
      () => document.querySelector("#place-save-text").textContent === "Move here" && document.querySelector("#place-total").textContent === "1 conversation",
      { timeout: 15000, polling: 200 },
    );
    await second.page.$eval("#scroller", (element) => {
      element.scrollTop = 0;
    });
    await second.click("return");
    await second.note("You are back at your place.");
    const arrived = await second.page.evaluate(() => {
      const frame = document.querySelector("#scroller").getBoundingClientRect();
      const box = document.querySelector("#p-twin-again").getBoundingClientRect();
      return box.top >= frame.top && box.bottom <= frame.bottom;
    });
    assert.equal(arrived, true, "the place is in view");
    await second.click("clear");
    await second.note("Place removed.");
  } finally {
    await browser?.close().catch(() => {});
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

// Gemini, once allowed, over a restart of the browser: the reader is not asked
// again, and a page is read without a visit to the popup.
async function checkGeminiRestart(name) {
  const profile = mkdtempSync(path.join(os.tmpdir(), `readela-${name}-gemini-restart-`));
  let browser = null;
  try {
    for (const time of ["first", "second"]) {
      const started = await start(name, "light", profile);
      browser = started.browser;
      await started.welcome?.close();
      if (time === "first") await allowGemini(name, browser, started.popupUrl);
      const page = await openFixture(browser, [], GEMINI_FIXTURE_URL);
      await waitForMark(page, "#g-p-en-start", "rtl");
      await browser.close();
      browser = null;
    }
  } finally {
    await browser?.close().catch(() => {});
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

// ---------------------------------------------------------------------------

// One part, in this process. What it found goes to the process that started it.

async function runPart(name, part) {
  const report = { steps: [] };
  const alone = async (title, body) => {
    try {
      await body();
      report.steps.push({ title, ok: true });
      console.log(`  ok    ${title}`);
    } catch (error) {
      const detail = String(error?.message ?? error).split("\n").slice(0, 12).join("\n");
      report.steps.push({ title, ok: false, error: detail });
      console.log(`  FAIL  ${title}\n        ${detail}`);
    }
  };

  if (part === "restart") {
    await alone("a saved place survives a restart of the browser and is returned to afterwards", () => checkRestart(name));
    // Chrome forgets an extension that the protocol installed, and with it what
    // the reader allowed, when it is closed: there is nothing to restart there.
    if (name === "firefox") await alone("Gemini that was allowed is still read after a restart of the browser", () => checkGeminiRestart(name));
    return report;
  }

  if (part === "install") {
    await alone("after install one page opens, once, and a look picked on it is used; a conversation that was open before says how to start, and one press starts it", () => checkInstall(name));
    return report;
  }

  // A launch for the dark theme, where it cannot be switched at runtime.
  const started = await start(name, part === "dark" ? "dark" : "light");
  if (started.unavailable) return { unavailable: started.unavailable, steps: [] };
  const { browser, popupUrl, input, welcome } = started;
  try {
    report.version = await browser.version();
    await welcome?.close();
    report.headless = headless;
    if (part === "dark") {
      await alone("dark theme: popup contrast and 320px fit; Paper and Night at 10:1 on the reading surface only", async () => {
        const page = await openFixture(browser, []);
        await waitForMark(page, "#p-en-start", "rtl");
        const ui = await openStandInPopup(browser, name);
        const popup = await openPopup(browser, popupUrl);
        const choose = (group, value) => popup.$eval(`input[name="${group}"][value="${value}"]`, (element) => element.click());
        await checkTheme({ name, ui, page, scheme: "dark", emulate: false, report, choose });
      });
    } else if (part === "live") {
      const popup = await openPopup(browser, popupUrl);
      await popup.$eval('input[name="size"][value="110"]', (element) => element.click());
      report.live = {};
      for (const [label, address] of [["chatgpt", "https://chatgpt.com/"], ["claude", "https://claude.ai/"]]) {
        report.live[label] = await runLive(name, browser, address, label);
        console.log(`  live ${label}: ${JSON.stringify(report.live[label])}`);
      }
    } else {
      report.steps = await runSuite(name, part, browser, popupUrl, input, input ? ["light", "dark"] : ["light"], report);
    }
  } finally {
    await browser.close();
  }
  return report;
}

// ---------------------------------------------------------------------------
// Every part in a process of its own, several at a time

const PART_LIMIT_MS = 300000;

function runInProcess(name, part) {
  return new Promise((resolve) => {
    const began = Date.now();
    const child = fork(fileURLToPath(import.meta.url), [...args, "--one-part", `${name}/${part}`], { silent: true });
    let said = "";
    let report = null;
    // A browser that no longer answers does not hold up the run.
    const limit = setTimeout(() => {
      said += `\n  stopped after ${PART_LIMIT_MS / 1000} s`;
      child.kill();
    }, PART_LIMIT_MS);
    child.stdout.on("data", (chunk) => (said += chunk));
    child.stderr.on("data", (chunk) => (said += chunk));
    child.on("message", (message) => (report = message));
    child.on("close", (code) => {
      clearTimeout(limit);
      const seconds = Math.round((Date.now() - began) / 1000);
      // A part that ended without a report, or reported no check, has not passed.
      report ??= { steps: [{ title: `${part}: the part ran to its end`, ok: false, error: `ended with code ${code} and no report` }] };
      if (!report.unavailable && part !== "live" && report.steps.length === 0) report.steps.push({ title: `${part}: the part has checks`, ok: false, error: "none ran" });
      console.log(`\n${name}, ${part}: ${report.unavailable ? `not run, ${report.unavailable}` : `${seconds} s`}\n${said.trimEnd()}`);
      resolve({ name, part, seconds, report });
    });
  });
}

async function main() {
  const wanted = option("--part")?.split(",") ?? [...Object.keys(PARTS), ...(flag("--live") ? ["live"] : [])];
  for (const part of wanted) if (part !== "live" && !(part in PARTS)) throw new Error(`no part "${part}"; the parts are ${Object.keys(PARTS).join(", ")}`);
  const queue = wanted.flatMap((part) => selected.filter((name) => (PARTS[part]?.browsers ?? selected).includes(name)).map((name) => [name, part]));
  const jobs = Math.max(1, Number(option("--jobs") ?? Math.min(4, os.availableParallelism())));

  const began = Date.now();
  const done = [];
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) done.push(await runInProcess(...next));
  };
  await Promise.all(Array.from({ length: jobs }, work));

  const summary = { startedAt: new Date(began).toISOString(), seconds: Math.round((Date.now() - began) / 1000), jobs, browsers: {} };
  let failed = false;
  for (const name of selected) {
    const mine = done.filter((entry) => entry.name === name);
    const missing = mine.find((entry) => entry.report.unavailable);
    if (missing || mine.length === 0) {
      summary.browsers[name] = { unavailable: missing?.report.unavailable ?? "no part of the run is for this browser" };
      console.log(`\n${name}: not run: ${summary.browsers[name].unavailable}`);
      if (option("--browser")) failed = true;
      continue;
    }
    const steps = mine.flatMap(({ part, report }) => report.steps.map((entry) => ({ part, ...entry })));
    const bad = steps.filter((entry) => !entry.ok);
    if (bad.length > 0) failed = true;
    summary.browsers[name] = {
      version: mine.find((entry) => entry.report.version)?.report.version,
      headless,
      passed: steps.length - bad.length,
      failed: bad.length,
      steps,
      parts: Object.fromEntries(mine.map(({ part, seconds, report }) => [part, { seconds, ...report, steps: undefined }])),
    };
    console.log(`\n${name} ${summary.browsers[name].version}: ${steps.length - bad.length} passed, ${bad.length} failed`);
    for (const entry of bad) console.log(`  FAIL  ${entry.part}: ${entry.title}`);
  }
  writeFileSync(path.join(results, "e2e-report.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`\n${summary.seconds} s; report: ${path.relative(root, path.join(results, "e2e-report.json"))}`);
  process.exitCode = failed ? 1 : 0;
}

mkdirSync(results, { recursive: true });
if (option("--one-part")) {
  const [name, part] = option("--one-part").split("/");
  let report;
  try {
    report = await runPart(name, part);
  } catch (error) {
    const detail = String(error?.stack ?? error).split("\n").slice(0, 12).join("\n");
    console.log(`  FAIL  ${part}: could not start or finish\n        ${detail}`);
    report = { steps: [{ title: `${part}: started and finished`, ok: false, error: detail }] };
  }
  process.send(report, () => process.disconnect());
} else {
  await main();
}
