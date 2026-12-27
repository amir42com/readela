import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import {
  BUNDLED_FONTS,
  DIRECTION_MODES,
  FONT_CHOICES,
  FONT_LICENCES,
  LOOKS,
  SIZE_CHOICES,
  SPACING_CHOICES,
  THEMES,
  THEME_CHOICES,
  WIDTH_CHOICES,
  conversationId,
} from "../../src/core/index.js";
import { OPTIONAL_SITE } from "../../src/browser/access.js";
import { COMMANDS } from "../../src/browser/shortcut.js";
import { SITES, matchPatterns, optionalPatterns, siteFor } from "../../src/page/sites/index.js";

const readJson = (file) => JSON.parse(readFileSync(new URL(`../../src/manifest/${file}`, import.meta.url), "utf8"));
const manifest = readJson("base.json");
const source = (file) => readFileSync(new URL(`../../src/${file}`, import.meta.url), "utf8");
// Every file of the page integration but the adapters, a new one included.
const PAGE_FILES = readdirSync(new URL("../../src/page/", import.meta.url))
  .filter((name) => name.endsWith(".js"))
  .map((name) => `page/${name}`);
const fixture = (name) => readFileSync(new URL(`../e2e/fixtures/${name}`, import.meta.url), "utf8");

test("every site adapter satisfies the site contract", () => {
  assert.deepEqual(SITES.map((site) => site.name), ["ChatGPT", "Claude", "Gemini"]);
  assert.deepEqual(SITES.map((site) => site.id), ["chatgpt", "claude", "gemini"]);
  for (const site of SITES) {
    assert.ok(site.hosts.length > 0, site.name);
    for (const host of site.hosts) assert.match(host, /^[a-z0-9-]+(\.[a-z0-9-]+)+$/, `${site.name}: ${host}`);
    // Every adapter says where the conversation is, whose a message is, and
    // which part of a response is reading text; nothing else is ever coloured.
    for (const required of ["scope", "exclude", "user", "prose", "capsule"]) {
      assert.ok(typeof site[required] === "string" && site[required].length > 0, `${site.name}.${required}`);
    }
    for (const optional of ["within", "extraBlocks", "scroller", "turn", "turnElement", "blockColumn", "order", "rows", "rowShown", "rowPlacement", "token"]) {
      if (optional in site) assert.ok(typeof site[optional] === "string" && site[optional].length > 0, `${site.name}.${optional}`);
    }
    assert.ok(site.conversation.length > 0, `${site.name}.conversation`);
    for (const pattern of site.conversation) assert.ok(pattern instanceof RegExp, `${site.name}.conversation`);
    // The composer and every other editable field are excluded on every site.
    for (const editable of ["textarea", "input", "[contenteditable]", '[role="textbox"]', "form", "button"]) {
      assert.ok(site.exclude.includes(editable), `${site.name} excludes ${editable}`);
    }
    // The application shell is the site's.
    for (const shell of ["nav", "aside", "header", "footer", '[role="dialog"]', '[role="navigation"]']) {
      assert.ok(site.exclude.includes(shell), `${site.name} excludes ${shell}`);
    }
    // The reader's own message is never the reading surface.
    assert.notEqual(site.user, site.prose, site.name);
  }
});

test("the test conversations carry the hooks each adapter names, as observed on the sites", () => {
  const pages = { chatgpt: fixture("conversation.html"), claude: fixture("claude-conversation.html"), gemini: fixture("gemini-conversation.html") };
  const hooks = {
    chatgpt: [
      'data-markdown-text-style="assistant-message"',
      'data-user-message-bubble="true"',
      'data-markdown-copy="code-block"',
      'data-markdown-copy="inline-code"',
      "data-turn-key=",
      "data-app-action-timeline-scroll",
      "data-interactive-row-link=",
    ],
    claude: [
      'data-testid="assistant-message"',
      'data-testid="user-message"',
      "standard-markdown",
      "data-not-prose",
      "data-turn-key=",
      "data-index=",
      'data-autoscroll-container="true"',
      "data-row-main-button=",
      "data-row-key=",
      'aria-current="page"',
    ],
    gemini: [
      "<chat-window>",
      "<user-query",
      "<message-content",
      'class="markdown ',
      "<code-block",
      'class="conversation-container ',
      'data-test-id="conversation"',
      "max-width: 708px",
    ],
  };
  for (const site of SITES) {
    for (const hook of hooks[site.id]) assert.ok(pages[site.id].includes(hook), `${site.name} fixture has ${hook}`);
    // The hook each adapter relies on is one the fixture was checked for above.
    const named = [site.user, site.prose, site.capsule, site.token, site.scroller, site.turn, site.order, site.rows, site.rowShown]
      .filter(Boolean)
      .join(" ");
    for (const hook of hooks[site.id]) {
      const word = hook.replace(/=.*$/, "");
      if (word.startsWith("data-") && !/testid/.test(word)) assert.ok(named.includes(word), `${site.name} adapter names ${word}`);
    }
  }
});

test("no host is served by two adapters", () => {
  const hosts = SITES.flatMap((site) => site.hosts);
  assert.equal(new Set(hosts).size, hosts.length);
});

test("the manifest requests exactly the supported hosts and nothing broader", () => {
  assert.equal(manifest.content_scripts.length, 1);
  assert.deepEqual(manifest.content_scripts[0].matches, matchPatterns());
  assert.deepEqual(matchPatterns(), ["https://chatgpt.com/*", "https://claude.ai/*"]);
  // A site the reader allows separately is in no list the browser grants at install.
  assert.deepEqual(manifest.optional_host_permissions, optionalPatterns());
  assert.deepEqual(optionalPatterns(), ["https://gemini.google.com/*"]);
  assert.deepEqual(manifest.permissions, ["storage", "scripting"]);
  for (const browser of ["chrome.json", "firefox.json"]) {
    const built = { ...manifest, ...readJson(browser) };
    assert.deepEqual(built.permissions, ["storage", "scripting"], browser);
    assert.deepEqual(built.optional_host_permissions, optionalPatterns(), browser);
    for (const key of ["host_permissions", "optional_permissions"]) {
      assert.equal(key in built, false, `${browser}: ${key}`);
    }
  }
});

test("three commands, with no key of their own, and a background component of one file that passes them on and is the one writer of bookmarks", () => {
  // The reader gives a command a key in the browser's own settings, or none.
  assert.deepEqual(manifest.commands, {
    bookmark: { description: "Save my place in the conversation, or move it here" },
    "bookmark-return": { description: "Return to my place" },
    "bookmark-remove": { description: "Remove my place" },
  });
  assert.doesNotMatch(JSON.stringify(manifest.commands), /suggested_key|_execute/);
  // Each command asks the page for what the popup's button of that name asks.
  assert.deepEqual(
    COMMANDS.map(({ name, request, label }) => [name, request, label]),
    [
      ["bookmark", "quick", "Save or move"],
      ["bookmark-return", "go", "Return"],
      ["bookmark-remove", "clear", "Remove"],
    ],
  );
  assert.deepEqual(Object.keys(manifest.commands), COMMANDS.map((command) => command.name));
  // A service worker in Chrome, a non-persistent script in Firefox: the same one file.
  assert.equal("background" in manifest, false);
  assert.deepEqual(readJson("chrome.json").background, { service_worker: "background.js" });
  assert.deepEqual(readJson("firefox.json").background, { scripts: ["background.js"] });

  // The component listens for the commands, and for requests to change the
  // stored bookmarks, which it hands to the one writer. It keeps no time,
  // asks for nothing, and holds nothing of its own between two changes.
  const background = source("background/main.js");
  assert.deepEqual(background.match(/\S+\.addListener\(\w+\)/g), [
    "api.commands?.onCommand?.addListener(onCommand)",
    "api.runtime.onInstalled?.addListener(onInstalled)",
    "api.permissions?.onAdded?.addListener(onAccessGiven)",
    "api.permissions?.onRemoved?.addListener(onAccessTaken)",
  ]);
  // The page for a new reader opens for an install and for nothing else.
  assert.match(background, /if \(reason !== "install"\) return;/);
  // Where the browser has no commands (Firefox for Android) it still loads.
  assert.match(background, /api\.commands\?\.onCommand\?\.addListener\(onCommand\)/);
  assert.match(background, /^answerMarkChanges\(createMarkWriter\(\)\);$/m);
  const idle = /setTimeout|setInterval|alarms|fetch\(|XMLHttpRequest|WebSocket|importScripts|onStartup|onConnect|keepAlive/;
  assert.doesNotMatch(background, idle);
  assert.doesNotMatch(background, /api\.storage|new Map|new Set|^(?:let|var) /m);
  // It reaches the page through the one exchange the popup uses.
  assert.match(background, /askTab\(target, request\)/);
  const messages = source("browser/messages.js");
  assert.match(messages, /MARK_REQUESTS = Object\.freeze\(\["status", "set", "go", "clear", "quick"\]\)/);

  // What it runs for a change: nothing that waits or reaches out either, a
  // request from this extension only, and nothing kept by the writer but the
  // order of the changes.
  const storage = source("browser/storage.js");
  for (const part of [messages, storage]) assert.doesNotMatch(part, idle);
  assert.equal(messages.match(/sender\.id !== api\.runtime\.id/g).length, 2);
  const begins = storage.indexOf("export function createMarkWriter");
  const writer = storage.slice(begins, storage.indexOf("\n}\n", begins));
  assert.deepEqual(writer.match(/^ {2}(?:let|const) \w+/gm), ["  let last"]);
  // A page asks the writer and never writes the bookmarks itself; the popup
  // does not write them at all.
  assert.match(source("content/main.js"), /store: askStore/);
  assert.ok(source("content/main.js").includes("askWriter(request).then("), "and waits for the writer's answer only so long");
  for (const file of ["content/main.js", ...PAGE_FILES, "ui/popup.js", "ui/welcome.js", "ui/looks.js"]) {
    assert.doesNotMatch(source(file), /changeMarks|createMarkWriter|storage\.local\.set\(\{ \[MARKS_KEY\]/, file);
  }
});

test("the page listens for no key to save with, and the popup records none", () => {
  // The only key event the page code names is among the kinds of input that
  // stop a search for a place; nothing is ever done on a particular key.
  for (const file of [...PAGE_FILES, "content/main.js", "browser/messages.js", "browser/storage.js"]) {
    const text = source(file);
    assert.doesNotMatch(text, /addEventListener\(\s*["'](keydown|keyup|keypress)/, file);
    assert.doesNotMatch(text, /\bevent\.(key|code)\b|\.(altKey|shiftKey|ctrlKey|metaKey)\b/, file);
  }
  assert.match(source("page/search.js"), /const TAKEOVER = \["wheel", "touchstart", "pointerdown", "keydown"\];/);
  // The popup shows the key the browser holds and opens the browser's own
  // settings; it has no field or listener that takes one.
  const popup = source("ui/popup.js") + source("ui/popup.html") + source("browser/shortcut.js");
  assert.doesNotMatch(popup, /keydown|keyup|keypress|commands\.update|suggested_key/);
  assert.match(source("browser/shortcut.js"), /chrome:\/\/extensions\/shortcuts/);
});

test("the page code creates no element and writes no markup", () => {
  // Readela's footprint in a page is attributes and custom properties. A
  // control of its own inside a site's interface would be an element.
  for (const file of [...PAGE_FILES, "content/main.js", "page/sites/chatgpt.js", "page/sites/claude.js", "page/sites/gemini.js", "browser/access.js"]) {
    assert.doesNotMatch(
      source(file),
      /createElement|createTextNode|attachShadow|innerHTML|outerHTML|insertAdjacent|\.append\(|\.prepend\(|\.appendChild\(|\.insertBefore\(|document\.write/,
      file,
    );
  }
});

test("the popup speaks of the reader's place: one button that fits the moment, and what it says stands under it", () => {
  const html = source("ui/popup.html");
  const script = source("ui/popup.js");
  assert.match(html, /id="place-return" hidden>Return to my place<\/button>/);
  assert.match(html, /<span id="place-save-text">Save my place<\/span>/);
  assert.match(script, /saved \? "Move here" : "Save my place"/);
  assert.match(html, /id="place-clear" aria-label="Remove my place"/);
  // At the limit the reader is told where a place can be removed.
  assert.match(script, /All \$\{MARK_LIMIT\} places are in use\. Open a conversation that has one and remove it there first\./);
  // A failed save is not said to have changed nothing: its answer may be what was lost.
  assert.match(script, /failed: "Could not confirm that your place was saved\."/);
  // One name for it, and no key is named.
  assert.doesNotMatch(`${html}\n${script.replace(/^\s*\/\/.*$/gm, "")}`, /[Bb]ookmark(?!s?\b\))|Alt\+Shift/);
  // Under the buttons, and nowhere else, stands what an action did.
  assert.ok(html.indexOf('id="place-note" role="status"') > html.indexOf('id="place-clear"'));
});

test("the popup offers the four looks first, and every setting under Adjust, which is closed until it is opened", () => {
  const html = source("ui/popup.html");
  const script = source("ui/popup.js");
  const names = (text) => [...text.matchAll(/data-look="(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(names(html), Object.keys(LOOKS));
  assert.deepEqual(names(source("ui/welcome.html")), Object.keys(LOOKS));
  assert.match(html, /<div id="rows" hidden>/);
  assert.match(html, /id="adjust" aria-expanded="false" aria-controls="rows"/);
  assert.ok(html.indexOf('data-look="night"') < html.indexOf('id="adjust"') && html.indexOf('id="adjust"') < html.indexOf('name="theme"'));
  // The rows, by the setting each one changes, the name a reader sees, and
  // the choices, which are the ones the preferences know.
  const rows = [...html.matchAll(/<div class="row" role="radiogroup" aria-labelledby="(\w+)-name">\s*<div class="row-name"><b id="\1-name">([^<]+)<\/b>/g)];
  assert.deepEqual(rows.map((match) => [match[1], match[2]]), [
    ["theme", "Appearance"],
    ["direction", "Direction"],
    ["font", "Font"],
    ["size", "Text size"],
    ["spacing", "Line spacing"],
    ["width", "Text width"],
  ]);
  const offered = (name) => [...html.matchAll(new RegExp(`name="${name}" value="([^"]+)"`, "g"))].map((match) => match[1]);
  assert.deepEqual(offered("theme"), THEME_CHOICES);
  assert.deepEqual(offered("direction"), DIRECTION_MODES);
  assert.deepEqual(offered("font"), FONT_CHOICES);
  assert.deepEqual(offered("size"), SIZE_CHOICES);
  assert.deepEqual(offered("spacing"), SPACING_CHOICES);
  assert.deepEqual(offered("width"), WIDTH_CHOICES);
  // Every choice has a name to be read out, and Original comes first in every row.
  assert.ok([...html.matchAll(/<input type="radio"[^>]*>/g)].every((match) => /aria-label="[^"]+"/.test(match[0])));
  assert.equal(html.match(/value="page" aria-label="Original"/g).length, 6);
  // Four places where something is said, each beside what it is about, and one that says what Readela does here.
  assert.deepEqual([...html.matchAll(/id="([\w-]+)" role="status"/g)].map((match) => match[1]), ["state-note", "site-note", "status", "place-note", "shortcut-note"]);
  assert.match(script, /SETTINGS_FAILED = "Could not save your changes\."/);
});

test("where Readela does nothing the popup says so plainly, and says what helps", () => {
  const html = source("ui/popup.html");
  const script = source("ui/popup.js");
  for (const words of ["Open a conversation to start", "No replies found on this page", "Reload the tab once."]) assert.ok(script.includes(words), words);
  assert.match(html, /<button type="button" id="reload">Reload this tab<\/button>/);
  // Reloading needs no permission, and happens for this button only.
  assert.equal(script.match(/reloadPage\(\)/g).length, 1);
  assert.doesNotMatch(source("browser/messages.js"), /permissions\./);
  // What the page can answer is what the popup has words for.
  const states = source("page/reader.js").match(/@returns \{((?:"\w+"(?: \| )?)+)\}/)[1].match(/\w+/g);
  for (const state of states) assert.match(script, new RegExp(`^  ${state}: "`, "m"), state);
});

test("every site has a switch in the popup; the site that needs access is asked for, there and on the first page, in answer to a press only", () => {
  const html = source("ui/popup.html");
  const script = source("ui/popup.js");
  const switches = [...html.matchAll(/<label><input type="checkbox" role="switch" data-site="(\w+)" \/><span>([^<]+)<\/span><\/label>/g)];
  assert.deepEqual(switches.map((match) => [match[1], match[2]]), SITES.map((site) => [site.id, site.name]));
  assert.deepEqual([...html.matchAll(/data-opens="(\w+)" href="([^"]+)"/g)].map((match) => [match[1], match[2]]), SITES.map((site) => [site.id, `https://${site.hosts[0]}`]));
  const asked = SITES.filter((site) => site.optional).map((site) => site.id);
  assert.deepEqual([OPTIONAL_SITE], asked);
  // Nothing but these two pages asks, once each, and only for what the manifest names.
  for (const file of ["ui/popup.js", "ui/welcome.js"]) assert.equal(source(file).match(/requestAccess\(\)/g).length, 1, file);
  assert.match(source("ui/welcome.js"), /addEventListener\("click", async \(\) => \{\s*await requestAccess\(\);/);
  for (const file of [...PAGE_FILES, "content/main.js", "background/main.js"]) assert.doesNotMatch(source(file), /requestAccess|permissions\.request/, file);
  assert.doesNotMatch(source("browser/access.js"), /https?:/);
});

test("the routes of a conversation on Gemini, and what is none", () => {
  const { conversation } = siteFor("gemini.google.com");
  const id = (path) => conversationId(conversation, path);
  for (const path of ["/app/a1b2c3d4e5f60718", "/u/1/app/a1b2c3d4e5f60718", "/gem/coding-partner/a1b2c3d4e5f60718", "/app/a1b2c3d4e5f60718/"]) assert.equal(id(path), "0:a1b2c3d4e5f60718", path);
  for (const path of ["/app", "/", "/app/download", "/gems/view", "/share/a1b2c3d4e5f6", "/library"]) assert.equal(id(path), null, path);
});

test("popup and first page share their colours with the page; the popup has no fixed height and no word that can be cut", () => {
  const shared = source("ui/shared.css");
  const styles = source("ui/popup.css");
  // The swatches and the sample show the colours the page really gets.
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.ok(shared.includes(`--${name}: ${theme.surface.toLowerCase()};`), `${name} surface`);
    assert.ok(shared.includes(`--${name}-text: ${theme.text.toLowerCase()};`), `${name} text`);
  }
  assert.match(shared, /:root\[data-theme="paper"\] \{\s*color-scheme: light;/);
  assert.match(shared, /:root\[data-theme="night"\] \{\s*color-scheme: dark;/);
  assert.match(shared, /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{/);
  assert.match(styles, /body \{[^}]*\bwidth: 360px;[^}]*\bmax-width: 100%;/);
  assert.match(styles, /html \{\s*overflow-y: auto;\s*\}/);
  assert.doesNotMatch(styles, /(?:^|\n)(?:html|body|main) \{[^}]*[^-]height:/);
  assert.doesNotMatch(styles, /text-overflow|line-clamp/);
  // Rules for little room are kept from the narrow room a browser starts sizing a popup in.
  for (const query of styles.match(/@media \([^{]*max-width[^{]*\{/g)) assert.match(query, /min-width: 120px/);
});

test("the web-accessible resources are the packaged fonts and nothing else, for the supported hosts only", () => {
  const fonts = [...new Set(BUNDLED_FONTS.map((font) => font.file))];
  assert.deepEqual(fonts, ["fonts/Vazirmatn-NL-wght.woff2", "fonts/InterVariable.woff2", "fonts/InterVariable-Italic.woff2"]);
  assert.deepEqual(manifest.web_accessible_resources, [{ resources: fonts, matches: [...matchPatterns(), ...optionalPatterns()] }]);
  for (const file of fonts) assert.ok(existsSync(new URL(`../../src/${file}`, import.meta.url)), `${file} is in the source tree`);
  // Each font travels with its licence, and the notes say where each came from.
  assert.deepEqual(FONT_LICENCES, ["fonts/OFL.txt", "fonts/Inter-LICENSE.txt"]);
  for (const file of FONT_LICENCES) {
    const licence = readFileSync(new URL(`../../src/${file}`, import.meta.url), "utf8");
    assert.match(licence, /SIL OPEN FONT LICENSE Version 1\.1/i, file);
  }
  const notes = readFileSync(new URL("../../src/fonts/README.md", import.meta.url), "utf8");
  for (const word of ["Vazirmatn", "v33.003", "Inter", "4.1", "InterVariable.woff2", "InterVariable-Italic.woff2"]) {
    assert.ok(notes.includes(word), `the font notes name ${word}`);
  }
});

test("the sidebar is marked only through the hook each adapter names, on the links of conversations", () => {
  for (const site of SITES) {
    // A link with an address, by a data hook; on a site whose navigation uses
    // the same hook, only under a row of a conversation.
    assert.match(site.rows, /^(\[data-[a-z-]+(="conversation")?\] )?a(\[data-[a-z-]+\])?\[href\]$/, site.name);
    assert.match(site.rows, /\[data-/, site.name);
    // A row is a link; the application shell stays excluded from everything else.
    assert.ok(site.exclude.includes("nav") && site.exclude.includes("aside"), site.name);
  }
});

test("the popup and the first page name a few outside addresses, as links that ask for nothing until they are followed", () => {
  const sites = SITES.map((site) => `https://${site.hosts[0]}`);
  const allowed = [...sites, "https://amir42.com", "https://github.com/amir42com/readela/issues"];
  assert.equal(manifest.homepage_url, "https://amir42.com");
  for (const file of ["ui/popup.html", "ui/welcome.html"]) {
    const html = source(file);
    const addresses = html.match(/https?:\/\/[^"'\s<>)]+/g);
    for (const address of addresses) assert.ok(allowed.includes(address), `${file}: ${address}`);
    for (const site of sites) assert.ok(addresses.includes(site), `${file}: ${site}`);
    const links = html.match(/<a\b[^>]*>/g);
    assert.equal(links.length, addresses.length, file);
    // From the popup they open beside the page, and tell it nothing.
    if (file === "ui/popup.html") for (const link of links) assert.match(link, /target="_blank" rel="noopener noreferrer"/);
    // Nothing is loaded from outside the extension.
    assert.doesNotMatch(html, /<(?:img|iframe|script|link)\b[^>]*(?:src|href)="(?:https?:)?\/\//);
    assert.doesNotMatch(html, /rel="(?:preconnect|prefetch|preload|dns-prefetch)/);
  }
  for (const file of ["ui/popup.js", "ui/popup.css", "ui/welcome.js", "ui/welcome.css", "ui/looks.js", "ui/shared.css"]) {
    assert.doesNotMatch(source(file), /https?:\/\/|@import|url\(/, file);
  }
});

test("site selection matches exact hosts only", () => {
  assert.equal(siteFor("chatgpt.com")?.name, "ChatGPT");
  assert.equal(siteFor("claude.ai")?.name, "Claude");
  assert.equal(siteFor("gemini.google.com")?.name, "Gemini");
  for (const host of ["www.claude.ai", "evil-claude.ai", "claude.ai.example.org", "chat.openai.com", "example.org", "google.com", "bard.google.com", ""]) {
    assert.equal(siteFor(host), null, host);
  }
});
