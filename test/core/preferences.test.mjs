import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BUNDLED_FONTS,
  DEFAULT_PREFERENCES,
  LOOKS,
  SPACING_CHOICES,
  WIDTH_CHOICES,
  changesPage,
  isOnFor,
  lookOf,
  normalizePreferences,
  resolveDirection,
  resolveTypography,
} from "../../src/core/index.js";

test("defaults leave colours and typography to the page and decide direction automatically", () => {
  assert.deepEqual(normalizePreferences(undefined), { ...DEFAULT_PREFERENCES });
  assert.deepEqual(resolveTypography(DEFAULT_PREFERENCES), { fontFamily: null, fontFamilyRtl: null, scale: null, lineHeight: null });
  assert.equal(DEFAULT_PREFERENCES.direction, "auto");
  assert.equal(DEFAULT_PREFERENCES.theme, "page");
});

test("malformed stored data falls back to defaults field by field", () => {
  for (const raw of [null, "on", 7, [], { enabled: "yes", direction: "up", theme: 1, font: 3, size: 125, spacing: null }]) {
    assert.deepEqual(normalizePreferences(raw), { ...DEFAULT_PREFERENCES }, JSON.stringify(raw));
  }
  assert.deepEqual(normalizePreferences({ enabled: false, direction: "rtl", font: "comic", size: "125" }), {
    ...DEFAULT_PREFERENCES,
    enabled: false,
    direction: "rtl",
    size: "125",
  });
});

test("unknown fields are dropped, so only preferences are ever stored", () => {
  const normalized = normalizePreferences({ enabled: true, message: "private text", history: ["a"] });
  assert.deepEqual(Object.keys(normalized).sort(), Object.keys(DEFAULT_PREFERENCES).sort());
});

test("version 1 preferences migrate: every remaining choice is kept and serif returns to the page's font", () => {
  const v1 = (fields) => ({ version: 1, enabled: true, direction: "auto", font: "page", size: "page", spacing: "page", ...fields });
  const v2 = (fields) => ({ ...DEFAULT_PREFERENCES, ...fields });

  for (const direction of ["auto", "rtl", "ltr"]) {
    assert.deepEqual(normalizePreferences(v1({ direction })), v2({ direction }), direction);
  }
  assert.deepEqual(normalizePreferences(v1({ font: "sans" })), v2({ font: "sans" }));
  assert.deepEqual(normalizePreferences(v1({ font: "serif" })), v2({ font: "page" }));
  assert.deepEqual(
    normalizePreferences(v1({ enabled: false, direction: "rtl", font: "serif", size: "140", spacing: "1.9" })),
    v2({ enabled: false, direction: "rtl", font: "page", size: "140", spacing: "1.75" }),
  );
  // The new aspect starts unchanged, and the stored version moves forward.
  assert.equal(normalizePreferences(v1({})).theme, "page");
  assert.equal(normalizePreferences(v1({})).version, 2);
});

test("line spacing is Original, 1.5, 1.75 or 2.0, and an earlier choice is read as the one beside it", () => {
  assert.deepEqual(SPACING_CHOICES, ["page", "1.5", "1.75", "2.0"]);
  for (const spacing of SPACING_CHOICES) assert.equal(normalizePreferences({ spacing }).spacing, spacing);
  for (const [earlier, now] of [["1.6", "1.5"], ["1.9", "1.75"], ["2.2", "2.0"]]) {
    assert.equal(normalizePreferences({ spacing: earlier }).spacing, now, earlier);
    // Whatever version wrote it.
    assert.equal(normalizePreferences({ version: 1, spacing: earlier }).spacing, now, earlier);
  }
  for (const unknown of ["2", "1.50", 1.5, "3.0", null]) assert.equal(normalizePreferences({ spacing: unknown }).spacing, "page");
  assert.deepEqual(
    SPACING_CHOICES.map((spacing) => resolveTypography({ spacing }).lineHeight),
    [null, 1.5, 1.75, 2],
  );
  // Nothing else about the stored object changed.
  assert.equal(normalizePreferences({ spacing: "2.2" }).version, 2);
});

test("text width starts unchanged, also for a reader whose choices were stored before it existed", () => {
  assert.deepEqual(WIDTH_CHOICES, ["page", "narrow", "wide", "full"]);
  for (const width of WIDTH_CHOICES) assert.equal(normalizePreferences({ width }).width, width);
  for (const unknown of [undefined, "Wide", 60, null]) assert.equal(normalizePreferences({ width: unknown }).width, "page");
  const stored = { version: 2, enabled: true, direction: "auto", theme: "paper", font: "sans", size: "125", spacing: "1.75" };
  assert.deepEqual(normalizePreferences(stored), { ...stored, width: "page", off: [] });
});

test("Readela is on for every site until it is switched off for one; what is stored is a short list of site names", () => {
  assert.deepEqual(normalizePreferences({}).off, []);
  const preferences = normalizePreferences({ off: ["gemini", "claude", "gemini"] });
  assert.deepEqual(preferences.off, ["claude", "gemini"], "each once, in one order");
  assert.deepEqual(["chatgpt", "claude", "gemini"].map((site) => isOnFor(preferences, site)), [true, false, false]);
  assert.equal(isOnFor(normalizePreferences({ enabled: false }), "chatgpt"), false, "off altogether is off everywhere");
  for (const raw of ["claude", { claude: true }, [7, null, "", "Claude", "https://claude.ai/chat/1", "a b"], null]) {
    assert.deepEqual(normalizePreferences({ off: raw }).off, [], JSON.stringify(raw));
  }
  const many = Array.from({ length: 60 }, (_, index) => `site${String.fromCharCode(97 + (index % 26))}${index < 26 ? "" : "x"}`);
  assert.equal(normalizePreferences({ off: many }).off.length, 20);
  // It is no look and no reading aspect.
  assert.equal(lookOf({ ...LOOKS.paper, off: ["claude"] }), "paper");
  assert.equal(changesPage(normalizePreferences({ direction: "page", off: ["claude"] })), false);
});

test("a look sets every aspect but the direction, and is known by what it set", () => {
  assert.deepEqual(Object.keys(LOOKS), ["original", "comfort", "paper", "night"]);
  const aspects = Object.keys(DEFAULT_PREFERENCES).filter((name) => !["version", "enabled", "direction", "off"].includes(name));
  for (const [name, look] of Object.entries(LOOKS)) {
    assert.deepEqual(Object.keys(look).sort(), [...aspects].sort(), name);
    // Every value of a look is one the settings know.
    assert.deepEqual(normalizePreferences({ ...DEFAULT_PREFERENCES, ...look }), { ...DEFAULT_PREFERENCES, ...look }, name);
    for (const direction of ["page", "auto", "rtl", "ltr"]) assert.equal(lookOf({ direction, ...look }), name);
    assert.equal(lookOf({ enabled: false, ...look }), name);
    for (const change of [{ size: "140" }, { width: "wide" }]) assert.equal(lookOf({ ...look, ...change }), null, name);
  }
  // Original gives the page back, and a new reader starts from it.
  assert.equal(changesPage({ direction: "page", ...LOOKS.original }), false);
  assert.equal(lookOf(DEFAULT_PREFERENCES), "original");
});

test("the unchanged state of every aspect leaves the page alone", () => {
  const original = { direction: "page", theme: "page", font: "page", size: "page", spacing: "page", width: "page" };
  assert.equal(changesPage(original), false);
  for (const change of [{ direction: "auto" }, { theme: "paper" }, { font: "sans" }, { size: "110" }, { spacing: "1.5" }, { width: "narrow" }]) {
    assert.equal(changesPage({ ...original, ...change }), true, JSON.stringify(change));
  }
  // An unchanged direction decides nothing, even for clearly right-to-left text.
  assert.equal(resolveDirection({ counts: { rtl: 9, ltr: 0 }, mode: "page", context: "rtl" }), null);
});

test("typography choices resolve to presentation values", () => {
  assert.deepEqual(resolveTypography({ font: "page", size: "125", spacing: "1.75" }), {
    fontFamily: null,
    fontFamilyRtl: null,
    scale: 1.25,
    lineHeight: 1.75,
  });
  const stack = resolveTypography({ font: "sans" }).fontFamily;
  // The packaged faces come first, then system fonts only.
  assert.ok(stack.startsWith(`"Readela Sans Arabic", "Readela Sans Latin", system-ui`));
  // Each face is limited to its own script: Vazirmatn never shows Latin or
  // Hebrew, Inter never shows Arabic script or Hebrew.
  const [arabic, latin, italic] = BUNDLED_FONTS;
  assert.deepEqual(BUNDLED_FONTS.map((font) => `${font.family} ${font.style} ${font.weight}`), [
    "Readela Sans Arabic normal 100 900",
    "Readela Sans Latin normal 100 900",
    "Readela Sans Latin italic 100 900",
    "Readela Sans Arabic Text normal 100 900",
  ]);
  assert.match(arabic.unicodeRange, /U\+0600-06FF/);
  assert.doesNotMatch(arabic.unicodeRange, /U\+00|U\+05/);
  assert.match(latin.unicodeRange, /^U\+0000-02FF/);
  assert.doesNotMatch(latin.unicodeRange, /U\+05|U\+06|U\+07|U\+FB|U\+FE7/);
  assert.equal(italic.unicodeRange, latin.unicodeRange);
  // An italic of its own for Latin text; none is claimed for Arabic script.
  assert.equal(BUNDLED_FONTS.filter((font) => font.style === "italic").length, 1);
});

test("in text that reads right-to-left the space and the marks of a sentence are the Arabic-script font's", () => {
  const { fontFamily: stack, fontFamilyRtl: stackRtl } = resolveTypography({ font: "sans" });
  const [arabic, latin, , arabicText] = BUNDLED_FONTS;
  // The same file, declared once more: its own script, the space and the
  // marks of a sentence. Never a letter or a digit of the Latin script.
  assert.equal(arabicText.file, arabic.file);
  assert.ok(arabicText.unicodeRange.startsWith(`${arabic.unicodeRange}, U+0020, U+00A0, `));
  const added = arabicText.unicodeRange.slice(arabic.unicodeRange.length + 2).split(", ");
  const points = added.flatMap((range) => {
    const [from, to = from] = range.slice(2).split("-").map((value) => parseInt(value, 16));
    return Array.from({ length: to - from + 1 }, (_, index) => String.fromCodePoint(from + index));
  });
  assert.equal(points.join(""), "  !()-./:[]«»–—");
  assert.ok(points.every((point) => !/[\p{L}\p{N}]/u.test(point)));
  // Only the stack for right-to-left text names that face; the other is as it was.
  assert.equal(stackRtl, stack.replace('"Readela Sans Arabic"', '"Readela Sans Arabic Text"'));
  assert.ok(!stack.includes("Readela Sans Arabic Text"));
  assert.ok(stackRtl.startsWith(`"Readela Sans Arabic Text", "Readela Sans Latin", system-ui`));
  assert.equal(latin.family, "Readela Sans Latin");
});
