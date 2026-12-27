// The short text a store shows for the extension: in each language of the
// package, within the store's limit, and the same as in the listing kit. And
// what Microsoft Edge Add-ons is given: within its limits and naming no other
// browser, which its policies ask (docs/store-listing.md).

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const at = (file) => new URL(`../../${file}`, import.meta.url);
const read = (file) => readFileSync(at(file), "utf8");
const languages = readdirSync(at("src/_locales")).sort();
const LIMIT = 132; // Chrome Web Store, characters
const TITLE_LIMIT = 45; // the smallest among the stores

test("the manifest takes its name and description from the packaged languages", () => {
  const manifest = JSON.parse(read("src/manifest/base.json"));
  assert.equal(manifest.name, "__MSG_name__");
  assert.equal(manifest.short_name, "Readela");
  assert.equal(manifest.description, "__MSG_description__");
  assert.equal(manifest.default_locale, "en");
  assert.deepEqual(languages, ["ar", "en", "fa"]);
});

test("each language has the summary of the listing kit, within the limit", () => {
  const kit = read("docs/store-listing.md");
  for (const language of languages) {
    const messages = JSON.parse(read(`src/_locales/${language}/messages.json`));
    assert.deepEqual(Object.keys(messages), ["name", "description"], language);
    const { message } = messages.description;
    assert.ok(message.length <= LIMIT, `${language}: ${message.length} characters`);
    assert.ok(kit.includes(`\`\`\`text\n${message}\n\`\`\``), `${language}: the kit has the same summary`);
  }
});

const OTHER_BROWSERS = /chrome|firefox|safari|opera|brave|mozilla|کروم|فایرفاکس|كروم|فايرفوكس/i;
const kit = read("docs/store-listing.md");
const edge = kit.slice(kit.indexOf("## Microsoft Edge Add-ons"));
// The first text block after a line of the kit.
const block = (text, line) => {
  assert.equal(text.split(line).length, 2, `the kit has "${line.trim()}" once`);
  return text.split(line)[1].match(/```text\n([\s\S]*?)\n```/)[1];
};

test("each language has the title of the listing kit, with the product name, within the limit", () => {
  for (const language of languages) {
    const { message } = JSON.parse(read(`src/_locales/${language}/messages.json`)).name;
    assert.ok(message.length <= TITLE_LIMIT, `${language}: ${message.length} characters`);
    assert.ok(message.includes("Readela"), `${language}: the title names the product`);
    assert.ok(!OTHER_BROWSERS.test(message), `${language}: Microsoft Edge takes the same title`);
    assert.ok(kit.includes(`| ${message} | ${message.length} |`), `${language}: the kit has the same title`);
  }
});

test("the description for Microsoft Edge names no other browser and has the length asked for", () => {
  const texts = {
    en: [block(kit, "\n### Description\n"), block(edge, "The line that replaces the one with browsers, in English:")],
    fa: [block(kit, "\nDescription in Persian:\n"), block(edge, "\nIn Persian:\n")],
    ar: [block(kit, "\nDescription in Arabic:\n"), block(edge, "\nIn Arabic:\n")],
  };
  assert.deepEqual(Object.keys(texts).sort(), languages);
  for (const [language, [description, line]] of Object.entries(texts)) {
    const lines = description.split("\n");
    assert.equal(lines.filter((one) => OTHER_BROWSERS.test(one)).length, 1, `${language}: one line names browsers`);
    const text = lines.map((one) => (OTHER_BROWSERS.test(one) ? line : one)).join("\n");
    assert.ok(!OTHER_BROWSERS.test(text), language);
    assert.ok(text.length >= 250 && text.length <= 10_000, `${language}: ${text.length} characters`);
    const { message } = JSON.parse(read(`src/_locales/${language}/messages.json`)).description;
    assert.ok(!OTHER_BROWSERS.test(message), `${language}: the short description`);
  }
  assert.ok(!OTHER_BROWSERS.test(block(edge, "### 6. Notes for certification")), "the notes");
});

test("the search terms for Microsoft Edge are within its limits", () => {
  const terms = block(edge, "\nSearch terms:\n").split("\n");
  assert.ok(terms.length <= 7);
  assert.ok(terms.every((term) => term.length <= 30));
  assert.ok(terms.join(" ").split(" ").length <= 21);
});

test("the privacy policy for Microsoft Edge names the sites and permissions of the manifest, and no other browser", () => {
  const policy = read("docs/privacy-policy-edge.md");
  const manifest = JSON.parse(read("src/manifest/base.json"));
  assert.ok(!OTHER_BROWSERS.test(policy));
  const permissions = policy.slice(policy.indexOf("## Permissions"), policy.indexOf("## Children"));
  const hosts = manifest.content_scripts.flatMap((script) => script.matches).map((match) => new URL(match.replace("*", "")).host);
  for (const name of [...hosts, ...manifest.permissions]) assert.ok(permissions.includes(`\`${name}\``), name);
});
