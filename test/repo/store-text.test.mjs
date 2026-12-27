// The short text a store shows for the extension: in each language of the
// package, within the store's limit, and the same as in the listing kit.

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

test("each language has the title of the listing kit, with the product name, within the limit", () => {
  const kit = read("docs/store-listing.md");
  for (const language of languages) {
    const { message } = JSON.parse(read(`src/_locales/${language}/messages.json`)).name;
    assert.ok(message.length <= TITLE_LIMIT, `${language}: ${message.length} characters`);
    assert.ok(message.includes("Readela"), `${language}: the title names the product`);
    assert.ok(kit.includes(`| ${message} | ${message.length} |`), `${language}: the kit has the same title`);
  }
});
