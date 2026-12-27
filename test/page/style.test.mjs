import assert from "node:assert/strict";
import { test } from "node:test";

import { BUNDLED_FONTS, FONT_CHOICES, PAGE_MARK, SIZE_CHOICES, SPACING_CHOICES, THEMES, WIDTH_CHOICES } from "../../src/core/index.js";
import { buildCss } from "../../src/page/style.js";

test("the stylesheet has a rule for every non-default choice", () => {
  const css = buildCss();
  for (const font of FONT_CHOICES.filter((choice) => choice !== "page")) {
    assert.ok(css.includes(`[data-readela-font="${font}"]`), font);
  }
  for (const size of SIZE_CHOICES.filter((choice) => choice !== "page")) {
    assert.ok(css.includes(`[data-readela-size="${size}"]`), size);
  }
  for (const spacing of SPACING_CHOICES.filter((choice) => choice !== "page")) {
    assert.ok(css.includes(`[data-readela-spacing="${spacing}"]`), spacing);
  }
  for (const width of WIDTH_CHOICES.filter((choice) => choice !== "page")) {
    assert.ok(css.includes(`[data-readela-width="${width}"]`), width);
  }
  for (const [name, theme] of Object.entries(THEMES)) {
    assert.ok(css.includes(`html[data-readela-theme="${name}"]`), name);
    assert.ok(css.includes(`--readela-surface: ${theme.surface};`), `${name} surface`);
    assert.ok(css.includes(`--readela-text: ${theme.text};`), `${name} text`);
  }
});

test("the only resources the stylesheet names are the packaged fonts, and nothing remote", () => {
  const chrome = (file) => `chrome-extension://__MSG_@@extension_id__/${file}`;
  for (const fontUrl of [undefined, chrome]) {
    const css = buildCss(fontUrl ? { fontUrl } : undefined);
    assert.equal(css.match(/@font-face/g).length, BUNDLED_FONTS.length);
    const urls = [...css.matchAll(/url\(([^)]*)\)/g)].map((match) => match[1]);
    assert.deepEqual(urls, BUNDLED_FONTS.map((font) => `"${fontUrl ? fontUrl(font.file) : font.file}"`));
    assert.doesNotMatch(css, /@import|https?:|local\(/);
  }
  // Each face is limited to the characters of its own script, and Latin text
  // has an italic of its own.
  const faces = buildCss().match(/@font-face \{[^}]*\}/g);
  assert.equal(faces.length, 4);
  for (const [index, font] of BUNDLED_FONTS.entries()) {
    assert.ok(faces[index].includes(`font-family: "${font.family}";`));
    assert.ok(faces[index].includes(`font-style: ${font.style};`));
    assert.ok(faces[index].includes(`unicode-range: ${font.unicodeRange};`));
  }
  // The Latin faces are declared without kerning; the Arabic-script ones keep theirs.
  assert.deepEqual(
    faces.map((face) => face.includes('font-feature-settings: "kern" 0;')),
    BUNDLED_FONTS.map((font) => font.family === "Readela Sans Latin"),
  );
  assert.equal(buildCss().match(/font-feature-settings/g).length, 2);
});

test("Readela Sans leaves code, mathematics and units of the site's to their own fonts", () => {
  const rule = buildCss().split("\n").find((line) => line.startsWith('html[data-readela-font="sans"]'));
  assert.ok(rule.includes('font-family: var(--readela-font, "Readela Sans Arabic", "Readela Sans Latin", system-ui'));
  for (const kept of ["pre", "code", "kbd", "samp", "math", ".katex", "mjx-container", "svg", "[data-readela-unit]", "[data-readela-token]"]) {
    assert.ok(rule.includes(kept), kept);
  }
  assert.ok(rule.includes("[data-readela-top]:not(pre):not([data-readela-unit])"));
});

test("the fonts of reading text follow the direction Readela gave the block, and nothing else sets them", () => {
  const lines = buildCss().split("\n");
  const sets = lines.filter((line) => line.includes("--readela-font:"));
  assert.deepEqual(sets.map((line) => line.slice(0, line.indexOf(" {"))), [
    'html[data-readela-font="sans"] [data-readela-dir="rtl"]',
    'html[data-readela-font="sans"] :is([data-readela-dir="ltr"], [data-readela-ltr])',
  ]);
  // Right-to-left text: the Arabic-script font with the space and the marks
  // of a sentence. Left-to-right text and a web address kept whole: as declared.
  assert.ok(sets[0].includes('--readela-font: "Readela Sans Arabic Text", "Readela Sans Latin", system-ui'));
  assert.ok(sets[1].includes('--readela-font: "Readela Sans Arabic", "Readela Sans Latin", system-ui'));
  // The property is read in one place, and does nothing unless Readela Sans is chosen.
  assert.equal(lines.filter((line) => line.includes("var(--readela-font")).length, 1);
  assert.ok(lines.filter((line) => line.includes("--readela-font")).every((line) => line.startsWith('html[data-readela-font="sans"]')));
});

test("a saved conversation's row gets a small bookmark that takes no part in the row's layout or input", () => {
  const css = buildCss();
  const start = css.indexOf("[data-readela-saved]::after {");
  assert.notEqual(start, -1);
  const rule = css.slice(start, css.indexOf("}", start));
  for (const part of ["position: absolute", "pointer-events: none", "clip-path: polygon(", `background: ${PAGE_MARK.mark}`, 'content: ""']) {
    assert.ok(rule.includes(part), part);
  }
  // About 8 by 14 pixels, centred on the row, in units that follow the page.
  assert.ok(rule.includes("inline-size: 0.5rem") && rule.includes("block-size: 0.875rem") && rule.includes("margin: -0.4375rem 0 0"));
  // Nothing else is said about a row: no colour, size or position of the row
  // itself. One placement differs by site, and nothing else does.
  const rows = css.split("\n").filter((line) => line.includes("data-readela-saved"));
  assert.ok(rows.every((line) => /\[data-readela-saved(="edge")?\]::after/.test(line)), "only the bookmark is styled");
  assert.deepEqual(
    rows.filter((line) => line.includes('="edge"')),
    ['[data-readela-saved="edge"]::after { inset-inline-start: -0.25rem !important; }'],
  );
  // Where colours are the system's, the shape is still drawn.
  assert.ok(css.includes("@media (forced-colors: active) { [data-readela-saved]::after { forced-color-adjust: none !important; background: Highlight !important; } }"));
});

test("text width sets the roots of response text and nothing in them, within the room there is", () => {
  const lines = buildCss().split("\n").filter((line) => line.includes("data-readela-width") && !line.includes('"blocks"] >'));
  const sized = Object.fromEntries(lines.map((line) => [line.match(/width="(\w+)"/)[1], line]));
  assert.deepEqual(Object.keys(sized), ["narrow", "wide", "full"]);
  // A root that is not the conversation's column can be narrowed, never widened.
  assert.ok(sized.narrow.startsWith('html[data-readela-width="narrow"] [data-readela-column]:not([data-readela-column="blocks"]) {'));
  assert.ok(sized.wide.startsWith('html[data-readela-width="wide"] [data-readela-column=""] {'));
  assert.ok(sized.full.startsWith('html[data-readela-width="full"] [data-readela-column=""] {'));
  // Without a measured room the site's column is the width.
  assert.ok(sized.narrow.includes(" inline-size: min(100%, 36rem) "));
  assert.ok(sized.wide.includes(" inline-size: max(100%, min(var(--readela-room, 0px), 60rem)) "));
  assert.ok(sized.full.includes(" inline-size: max(100%, var(--readela-room, 0px)) "));
});

test("where each block has a column of its own, width and size set the blocks: the same widths, and a larger text in a column no wider", () => {
  const lines = buildCss().split("\n").filter((line) => line.includes('[data-readela-column="blocks"] >'));
  const of = (choice) => lines.filter((line) => line.startsWith(`html[data-readela-${choice}"] `));
  for (const size of SIZE_CHOICES.filter((choice) => choice !== "page")) {
    const [rule, ...more] = of(`size="${size}`);
    assert.equal(more.length, 0, size);
    assert.ok(rule.includes(`--readela-scale: ${Number(size) / 100};`) && rule.includes("max-inline-size: calc(var(--readela-column) / var(--readela-scale, 1))"), size);
  }
  for (const [width, part] of [["narrow", "calc(36rem / "], ["wide", "calc(60rem / "], ["full", "100% - calc(5.5rem / "]]) {
    const [rule, ...more] = of(`width="${width}`);
    assert.equal(more.length, 0, width);
    assert.ok(rule.includes(part), width);
    // A table keeps the room the site gives it.
    assert.ok(rule.includes(":not(table)"), width);
    // Wide and Full are never narrower than the site's own column.
    assert.equal(rule.includes("max(calc(var(--readela-column)"), width !== "narrow", width);
  }
  assert.equal(lines.length, SIZE_CHOICES.length - 1 + WIDTH_CHOICES.length - 1);
});

test("the saved place on the page is the ribbon its conversation has in the site's list", () => {
  const css = buildCss();
  const shapes = [...css.matchAll(/clip-path: ([^!]+) !important/g)].map((match) => match[1]);
  assert.equal(shapes.length, 2);
  assert.equal(shapes[0], shapes[1]);
  // An approximate place is told by the shape as well: its ribbon is broken.
  assert.match(css, /\[data-readela-mark="approximate"\]::before \{ background: repeating-linear-gradient/);
});

test("every rule is keyed on a Readela mark, so the sheet is inert on an unmarked page", () => {
  const css = buildCss();
  const bodies = css.replace(/@font-face \{[^}]*\}/g, "").replace(/@keyframes [^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const selectors = [...bodies.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((match) => match[2].trim()).filter(Boolean);
  assert.ok(selectors.length > 10);
  for (const selector of selectors) assert.match(selector, /data-readela-/, selector);
});

test("reading themes colour the reading surface and its text, and nothing outside it", () => {
  const css = buildCss();
  const themed = css
    .split("\n")
    .filter((line) => /--readela-(surface|text|muted|link|rule|quote|code|code-text|code-line|head|selection|site-surface|site-text|island)/.test(line) && line.includes("{"));
  assert.ok(themed.length > 12);
  for (const line of themed) {
    const selector = line.slice(0, line.indexOf("{"));
    // Either the declaration of the palette on the root, or a rule inside a reading surface.
    assert.ok(/^html\[data-readela-theme="\w+"\] $/.test(selector) || selector.includes("[data-readela-sheet"), selector);
  }
});

test("what a part of the text means keeps a token of its own, and a unit that stays the site's is never recoloured", () => {
  const css = buildCss();
  const rule = (needle) => css.split("\n").filter((line) => line.includes(needle));
  // Links, inline code, table lines and headers, quotation bars, secondary text,
  // list markers and highlighted text each have their rule.
  for (const [needle, token] of [
    [":is(a, a *)", "--readela-link"],
    // Inline code is one thing on every site: the elements made for it and
    // what a site renders as inline code, which the reader marks.
    [":is(code, kbd, samp, [data-readela-token]):not([data-readela-island], [data-readela-island] *, pre, pre *, svg *):not([data-readela-mark])", "--readela-code"],
    [":is(code, kbd, samp, [data-readela-token], code *, kbd *, samp *, [data-readela-token] *)", "--readela-code-text"],
    ["box-shadow: inset 0 0 0 1px", "--readela-code-line"],
    [":is(table, thead, tbody, tfoot, tr, th, td)", "--readela-rule"],
    [":is(th, thead td)", "--readela-head"],
    [":is(blockquote):not([data-readela-island], [data-readela-island] *, pre, pre *, svg *) {", "--readela-quote"],
    // The bar of a quotation, where a site draws it as the border of a generated box.
    [":is(blockquote):not([data-readela-island], [data-readela-island] *, pre, pre *, svg *)::before,", "--readela-quote"],
    [":is(small, del, s, caption, figcaption)", "--readela-muted"],
    ["::marker", "--readela-muted"],
    [" mark:not(", "--readela-selection"],
  ]) {
    const lines = rule(needle);
    assert.equal(lines.length, 1, needle);
    assert.ok(lines[0].includes(`var(${token})`), `${needle} uses ${token}`);
  }
  // Borders are touched only on tables, quotations and inline code, so the
  // lines a formula is drawn with keep the text's colour.
  const borders = css.split("\n").filter((line) => line.includes("border-color") && line.includes("data-readela-top"));
  assert.deepEqual(
    borders.map((line) => line.match(/:is\(([^)]*)\):not\(/)?.[1]),
    ["code, kbd, samp, [data-readela-token]", "table, thead, tbody, tfoot, tr, th, td", "blockquote", "blockquote"],
  );
  // No colour of a site's is written anywhere: every colour is a token.
  assert.doesNotMatch(css.replace(/@font-face \{[^}]*\}/g, ""), /rgb\(|hsl\(|oklch\(|color\(/);
  // With the system's colours, inline code keeps an outline of its own.
  assert.ok(css.includes(":is(code, kbd, samp, [data-readela-token]):not([data-readela-island], [data-readela-island] *, pre, pre *, svg *) { outline: 1px solid CanvasText !important; outline-offset: -1px !important; } }"));
  // A table wider than the text carries the surface with it, to its sides
  // only, and only its outermost wrapper paints. Nothing is clipped.
  assert.ok(css.includes('[data-readela-sheet=""] > [data-readela-sheet="inner"] { box-shadow: 1.75rem 0 0 var(--readela-surface), -1.75rem 0 0 var(--readela-surface) !important; border-radius: 0.25rem !important; }'));
  assert.ok(css.includes('[data-readela-sheet="inner"] [data-readela-sheet="inner"] { background-color: transparent !important; }'));
  // Every rule for reading text leaves a kept unit and everything in it alone.
  const prose = css.split("\n").filter((line) => line.includes("[data-readela-sheet] > [data-readela-top]"));
  assert.ok(prose.length >= 10);
  for (const line of prose) {
    assert.ok(line.includes("[data-readela-top]:not(pre, [data-readela-island])"), line);
    if (line.includes(" :not(") || line.includes("):not(")) assert.ok(line.includes("[data-readela-island] *"), line);
  }
  // A kept unit gets only what the reader noted it needs: the site's text
  // colour, the site's background behind it, a rounded shape from its own
  // radii. A bare mark changes nothing, so a unit with an opaque background
  // and a colour of its own stays exactly as the site made it.
  const units = rule("[data-readela-island~=");
  assert.deepEqual(
    units.map((line) => line.slice(line.indexOf("[data-readela-island")).replace(/ !important/, "")),
    [
      '[data-readela-island~="text"] { color: var(--readela-site-text); }',
      '[data-readela-island~="surface"] { background-color: var(--readela-site-surface); }',
      '[data-readela-island~="round"] { border-radius: var(--readela-island-radius); }',
    ],
  );
  assert.ok(!css.includes("[data-readela-island] {"), "the bare mark has no rule of its own");
  // Nothing clips: no rule sets overflow, which would cut a focus ring or a control.
  assert.doesNotMatch(css, /overflow/);
});
