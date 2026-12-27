// The complete Readela stylesheet, as text.
//
// It is static: every rule is keyed on a `data-readela-*` attribute, so the
// sheet does nothing until the reader marks elements and nothing again once
// the marks are removed. The build writes this text to `content.css`.

import {
  BUNDLED_FONTS,
  FONT_CHOICES,
  PAGE_MARK,
  SIZE_CHOICES,
  SPACING_CHOICES,
  THEMES,
  WIDTH_CHOICES,
  resolveTypography,
} from "../core/index.js";

/** Attribute names: with the custom properties below, the whole footprint Readela leaves in a page. */
export const MARK = Object.freeze({
  dir: "data-readela-dir",
  top: "data-readela-top",
  ltr: "data-readela-ltr",
  align: "data-readela-align",
  plain: "data-readela-plain",
  mirror: "data-readela-mirror",
  column: "data-readela-column",
  sheet: "data-readela-sheet",
  island: "data-readela-island",
  unit: "data-readela-unit",
  token: "data-readela-token",
  saved: "data-readela-saved",
  place: "data-readela-mark",
  flash: "data-readela-flash",
  gutter: "data-readela-gutter",
  font: "data-readela-font",
  size: "data-readela-size",
  spacing: "data-readela-spacing",
  width: "data-readela-width",
  theme: "data-readela-theme",
});

export const ELEMENT_MARKS = Object.freeze([
  MARK.dir,
  MARK.top,
  MARK.ltr,
  MARK.align,
  MARK.plain,
  MARK.mirror,
  MARK.column,
  MARK.sheet,
  MARK.island,
  MARK.unit,
  MARK.token,
  MARK.place,
  MARK.flash,
  MARK.gutter,
]);
/** Marks on the root element, keyed by the preference each one carries. */
export const ROOT_MARKS = Object.freeze({
  font: MARK.font,
  size: MARK.size,
  spacing: MARK.spacing,
  width: MARK.width,
  theme: MARK.theme,
});

/** Custom properties set on a mirrored container; see `mirrorFor` in the reader. */
export const MIRROR_PROPERTIES = Object.freeze([
  "--readela-padding-start",
  "--readela-padding-end",
  "--readela-margin-start",
  "--readela-margin-end",
  "--readela-border-start",
  "--readela-border-end",
]);

/**
 * Custom properties set on the root element, as measured from the site, for
 * the parts of a response that keep the site's presentation: its own
 * background and text colour while a reading theme is on, and its own font
 * while Readela Sans is on.
 */
export const SITE_PROPERTIES = Object.freeze({
  surface: "--readela-site-surface",
  text: "--readela-site-text",
  font: "--readela-site-font",
});

/**
 * Custom property set on the root element while the text is set wider than
 * the site's column: the room there is for it, as measured.
 */
export const ROOM_PROPERTY = "--readela-room";

/**
 * Custom property set on the root element where each block of a response is
 * set in a column of its own: the site's own width of such a block.
 */
export const COLUMN_PROPERTY = "--readela-column";

// On such a block, how much larger than the site's its text is set.
const SCALE_PROPERTY = "--readela-scale";

/**
 * Custom property set on a part of a response that keeps the site's
 * presentation and whose own shape is rounded: the corner radii of the unit
 * inside it, so the site's background behind the unit has the unit's shape.
 */
export const ISLAND_RADIUS = "--readela-island-radius";

/**
 * Custom property the stylesheet sets on a block Readela gave a direction,
 * while Readela Sans is on: the fonts of the reading text in it.
 */
export const READING_FONT = "--readela-font";

/** Paragraph-like elements: the blocks a reader reads and can save a place at. */
export const TEXT_BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, dt, dd, th, td, caption, summary, figcaption";

/** Code, keyboard input and mathematics keep their own order, font and direction. */
export const PROTECTED = "pre, code, kbd, samp, var, math, .katex, mjx-container";

// Inline code as the reader sees it: the elements made for it, and whatever
// a site renders as inline code without one, which the reader marks.
const TOKENS = `code, kbd, samp, [${MARK.token}]`;
const IN_TOKENS = TOKENS.split(", ").map((token) => `${token} *`).join(", ");

// The cells of a table's head, also where a site makes them ordinary cells.
const HEADS = "th, thead td";

const CONTAINERS = "ul, ol, table, blockquote";

// Direct children of a reading surface that are part of the text flow without
// being reading blocks; they follow the surface instead of becoming islands.
export const FLOWING = "hr, br, math, .katex, .katex-display, .math-block, mjx-container";

// How far a reading surface reaches beyond its text: above and below, and
// what is added to that at the sides.
const SURFACE_AROUND = "0.875rem";
const SURFACE_BESIDE = "0.875rem";
const SURFACE_SIDE = "1.75rem";

function themeRules() {
  const themed = `html[${MARK.theme}]`;
  const sheet = `${themed} [${MARK.sheet}]`;
  const island = `[${MARK.island}]`;
  // Reading text: the reading blocks that sit directly on a surface.
  const prose = `${sheet} > [${MARK.top}]:not(pre, ${island})`;
  const within = `:is(${prose}, ${prose} *)`;
  // Inside reading text these keep the site's own colours: a code block is a
  // unit with its own background and syntax colours, and a drawing has its
  // own fills.
  const kept = `${island}, ${island} *, pre, pre *, svg *`;
  const unmarked = `:not([${MARK.place}])`;
  const rules = [];

  for (const [name, theme] of Object.entries(THEMES)) {
    rules.push(
      `html[${MARK.theme}="${name}"] {`,
      `  --readela-surface: ${theme.surface};`,
      `  --readela-text: ${theme.text};`,
      `  --readela-muted: ${theme.muted};`,
      `  --readela-link: ${theme.link};`,
      `  --readela-rule: ${theme.rule};`,
      `  --readela-quote: ${theme.quote};`,
      `  --readela-code: ${theme.code};`,
      `  --readela-code-text: ${theme.codeText};`,
      `  --readela-code-line: ${theme.codeLine};`,
      `  --readela-head: ${theme.head};`,
      `  --readela-selection: ${theme.selection};`,
      `  --readela-selection-text: ${theme.selectionText};`,
      `}`,
      // The saved place takes the theme's colours only on a themed surface.
      `html[${MARK.theme}="${name}"] [${MARK.sheet}] { --readela-mark: ${theme.mark}; --readela-mark-tint: ${theme.markTint}; }`,
    );
  }

  rules.push(
    // The reading surface: the root of a response's text. The shadows give it
    // a margin of its own colour, wider to the sides than above and below,
    // with round corners, without moving anything. Where the window leaves
    // less room than that, the surface reaches the edge.
    `${sheet} { background-color: var(--readela-surface) !important; color: var(--readela-text) !important; }`,
    `${sheet}:not([${MARK.sheet}="inner"]) { box-shadow: 0 0 0 ${SURFACE_AROUND} var(--readela-surface), ${SURFACE_BESIDE} 0 0 ${SURFACE_AROUND} var(--readela-surface), -${SURFACE_BESIDE} 0 0 ${SURFACE_AROUND} var(--readela-surface) !important; border-radius: 0.25rem !important; }`,
    // A wrapper that holds reading blocks (around a table) is part of the
    // surface at whatever width the site gives it. Where it is wider than the
    // text, it carries the surface with it: the same margin to its sides and
    // the same corners, so no strip or square corner shows beyond the text.
    // Only the outermost wrapper paints; nothing is clipped, and it scrolls
    // as the site made it.
    `${themed} [${MARK.sheet}=""] > [${MARK.sheet}="inner"] { box-shadow: ${SURFACE_SIDE} 0 0 var(--readela-surface), -${SURFACE_SIDE} 0 0 var(--readela-surface) !important; border-radius: 0.25rem !important; }`,
    `${themed} [${MARK.sheet}="inner"] [${MARK.sheet}="inner"] { background-color: transparent !important; }`,

    // Reading text takes the theme's colours whatever the site gave it, and
    // gives up backgrounds made for the site's own theme. What a part of the
    // text means stays visible: each kind has a token of its own.
    `:is(${prose}, ${prose} :not(${kept}, a, a *)) { color: var(--readela-text) !important; }`,
    `:is(${prose}, ${prose} :not(${kept}, ${TOKENS}, ${HEADS}, mark))${unmarked} { background-color: transparent !important; }`,
    `${prose} :is(a, a *):not(${kept}) { color: var(--readela-link) !important; }`,
    `${prose} a:not(${kept}) { text-decoration-line: underline !important; }`,
    // Inline code, keyboard and sample text, on every site alike: a colour, a
    // ground and a line of their own, so a name, a command or a version is
    // told from the sentence at a glance. The line is drawn inside the box,
    // so nothing moves.
    `${prose} :is(${TOKENS}):not(${kept})${unmarked} { background-color: var(--readela-code) !important; }`,
    `${prose} :is(${TOKENS}, ${IN_TOKENS}):not(${kept}) { color: var(--readela-code-text) !important; }`,
    `${prose} :is(${TOKENS}):not(${kept}) { border-color: transparent !important; box-shadow: inset 0 0 0 1px var(--readela-code-line) !important; }`,
    // The shape says it where colours are the system's.
    `@media (forced-colors: active) { ${prose} :is(${TOKENS}):not(${kept}) { outline: 1px solid CanvasText !important; outline-offset: -1px !important; } }`,
    `${within}:is(table, thead, tbody, tfoot, tr, th, td):not(${kept}) { border-color: var(--readela-rule) !important; }`,
    `${within}:is(${HEADS}):not(${kept})${unmarked} { background-color: var(--readela-head) !important; }`,
    `${within}:is(blockquote):not(${kept}) { border-color: var(--readela-quote) !important; }`,
    // A site can draw the bar of a quotation as the border of a generated box.
    `${within}:is(blockquote):not(${kept})::before, ${within}:is(blockquote):not(${kept})::after { border-color: var(--readela-quote) !important; }`,
    `${within}:is(small, del, s, caption, figcaption):not(${kept}) { color: var(--readela-muted) !important; }`,
    `${within}:is(li):not(${kept})::marker { color: var(--readela-muted) !important; }`,
    `${prose} mark:not(${kept}) { background-color: var(--readela-selection) !important; color: var(--readela-selection-text) !important; }`,
    `${sheet} > hr { color: var(--readela-rule) !important; border-color: var(--readela-rule) !important; background-color: var(--readela-rule) !important; }`,
    `${sheet} ::selection { background-color: var(--readela-selection) !important; color: var(--readela-selection-text) !important; }`,

    // Everything else in a response (a code block, a widget, an image) is a
    // unit that stays as the site made it. The reader notes on the unit what
    // it needs for that. Where its text takes its colour from around it, it
    // keeps the site's text colour. Unless it brings an opaque background of
    // its own, it sits on the site's own background, in the unit's own shape
    // where that is rounded, so it stays readable whichever theme the site
    // itself is in and no corner of another colour shows around it.
    `${sheet} [${MARK.island}~="text"] { color: var(${SITE_PROPERTIES.text}) !important; }`,
    `${sheet} [${MARK.island}~="surface"] { background-color: var(${SITE_PROPERTIES.surface}) !important; }`,
    `${sheet} [${MARK.island}~="round"] { border-radius: var(${ISLAND_RADIUS}) !important; }`,
  );
  return rules;
}

// The shape of the saved place, on the page and in the site's lists alike.
const RIBBON = "polygon(0 0, 100% 0, 100% 100%, 50% 68%, 0 100%)";

// A conversation that has a saved place, in the site's own lists: a small
// filled bookmark at the start of its row. The shape says it, not the colour
// alone. It is drawn from the link without taking part in the row's layout
// and takes no pointer input, so the row behaves as the site made it.
function rowRules() {
  const saved = `[${MARK.saved}]::after`;
  return [
    `${saved} {`,
    `  content: "" !important; position: absolute !important; display: block !important;`,
    `  inset-inline-start: 0 !important; inset-block-start: 50% !important;`,
    `  inline-size: 0.5rem !important; block-size: 0.875rem !important; margin: -0.4375rem 0 0 !important;`,
    `  padding: 0 !important; border: 0 !important; border-radius: 1px !important; opacity: 1 !important;`,
    `  background: ${PAGE_MARK.mark} !important; clip-path: ${RIBBON} !important;`,
    `  transform: none !important; pointer-events: none !important;`,
    `}`,
    // Where a site's row leaves no room before its text, the bookmark sits
    // on the row's edge instead. The same bookmark, a little further out.
    `[${MARK.saved}="edge"]::after { inset-inline-start: -0.25rem !important; }`,
    `@media (forced-colors: active) { ${saved} { forced-color-adjust: none !important; background: Highlight !important; } }`,
  ];
}

function markRules() {
  const place = `[${MARK.place}]`;
  const bar = `var(--readela-mark, ${PAGE_MARK.mark})`;
  const tint = `var(--readela-mark-tint, ${PAGE_MARK.markTint})`;
  return [
    // The saved place: a softly tinted block with a ribbon before it, the
    // same ribbon its conversation has in the site's list. Both are drawn
    // outside the text box, so nothing moves.
    `${place} { position: relative !important; background-color: ${tint} !important; box-shadow: 0 0 0 0.25rem ${tint}, 0.375rem 0 0 0.25rem ${tint}, -0.375rem 0 0 0.25rem ${tint} !important; border-radius: 0.25rem !important; }`,
    `${place}::before {`,
    `  content: "" !important; position: absolute !important; display: block !important;`,
    `  inset-block: 0.25rem auto !important; inset-inline: -1.375rem auto !important;`,
    `  inline-size: 0.625rem !important; block-size: 1.0625rem !important;`,
    `  margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important;`,
    `  background: ${bar} !important; clip-path: ${RIBBON} !important; opacity: 1 !important; transform: none !important; pointer-events: none !important;`,
    `}`,
    // Clear of the number or bullet of a list item and of the bar of a
    // quotation, and close to a table's cell.
    `li${place}::before { inset-inline-start: -3rem !important; }`,
    `blockquote ${place}:not(li)::before { inset-inline-start: -2.375rem !important; }`,
    `:is(td, th)${place}::before { inset-inline-start: -0.625rem !important; }`,
    // In a narrow window the ribbon stands close to the text, where it is seen.
    `@media (max-width: 40rem) { ${place}:not(li, td, th)::before { inline-size: 0.5rem !important; block-size: 0.875rem !important; inset-inline-start: -0.875rem !important; } }`,
    // An approximate place has a broken ribbon.
    `[${MARK.place}="approximate"]::before { background: repeating-linear-gradient(to bottom, ${bar} 0 0.25rem, transparent 0.25rem 0.375rem) !important; }`,

    // Shown briefly after Return so the eye finds the place.
    `[${MARK.flash}] { outline: 0.1875rem solid ${bar} !important; outline-offset: 0.5rem !important; animation: readela-flash 1.4s ease-out 1 !important; }`,
    `@keyframes readela-flash { from { outline-offset: 1.5rem; outline-color: transparent; } 35% { outline-color: ${bar}; } to { outline-offset: 0.5rem; } }`,
    `@media (prefers-reduced-motion: reduce) { [${MARK.flash}] { animation: none !important; } }`,
    `@media (forced-colors: active) { ${place} { outline: 2px solid Highlight !important; } ${place}::before { forced-color-adjust: none !important; background: Highlight !important; } }`,
  ];
}

// Text width, on the roots of response text. Never wider than the room there
// is, and never narrower than the site's column where wider is asked for. The
// text stays in the middle of the column, whichever way it reads.
const WIDTHS = Object.freeze({
  narrow: "min(100%, 36rem)",
  wide: `max(100%, min(var(${ROOM_PROPERTY}, 0px), 60rem))`,
  full: `max(100%, var(${ROOM_PROPERTY}, 0px))`,
});

// The same where the root is as wide as the region that scrolls and each
// block in it has a width of its own. The blocks that hold the text, a line
// between them and a code block follow the width; a table, which the site
// lets grow beyond the text, stays as it is. A larger text size enlarges a
// block's lengths with its text, so each is divided by the scale of the block
// it is on: the column stays the width it is.
const BLOCKS = `[${MARK.column}="blocks"]`;
const ownLength = (length) => `calc(${length} / var(${SCALE_PROPERTY}, 1))`;
const BLOCK_COLUMN = ownLength(`var(${COLUMN_PROPERTY})`);
const ROOM_BESIDE = ownLength("5.5rem");
const BLOCK_WIDTHS = Object.freeze({
  narrow: ownLength("36rem"),
  wide: `max(${BLOCK_COLUMN}, min(100% - ${ROOM_BESIDE}, ${ownLength("60rem")}))`,
  full: `max(${BLOCK_COLUMN}, 100% - ${ROOM_BESIDE})`,
});

function blockWidthRules() {
  const text = `[${MARK.top}]:not(table)`;
  return [
    ...SIZE_CHOICES.filter((size) => size !== "page").map(
      (size) =>
        `html[${MARK.size}="${size}"] ${BLOCKS} > ${text} { ${SCALE_PROPERTY}: ${resolveTypography({ size }).scale}; max-inline-size: ${BLOCK_COLUMN} !important; }`,
    ),
    ...Object.entries(BLOCK_WIDTHS).map(
      ([width, size]) => `html[${MARK.width}="${width}"] ${BLOCKS} > :is(${text}, hr, :has(pre)) { box-sizing: border-box !important; max-inline-size: ${size} !important; }`,
    ),
    // In a narrow region such a block reaches its edge and has the free space
    // inside: the ribbon of a saved place stands in it.
    `@container (max-width: 756px) { [${MARK.gutter}][${MARK.place}]:not(li, td, th)::before { inset-inline-start: 0.375rem !important; } }`,
  ];
}

function widthRules() {
  return WIDTH_CHOICES.filter((width) => width !== "page").map((width) => {
    const column = width === "narrow" ? `[${MARK.column}]:not(${BLOCKS})` : `[${MARK.column}=""]`;
    const size = WIDTHS[width];
    return `html[${MARK.width}="${width}"] ${column} { box-sizing: border-box !important; inline-size: ${size} !important; min-inline-size: 0 !important; max-inline-size: none !important; flex-shrink: 0 !important; margin-inline: calc((100% - ${size}) / 2) !important; }`;
  });
}

/**
 * The packaged fonts, each for the characters of its own script only. A file
 * is fetched from the extension itself, and only when such text is shown in
 * Readela Sans.
 *
 * @param {(file: string) => string} fontUrl
 */
export function fontFaces(fontUrl) {
  return BUNDLED_FONTS.flatMap((font) => [
    `@font-face {`,
    `  font-family: "${font.family}";`,
    `  src: url("${fontUrl(font.file)}") format("woff2");`,
    `  font-weight: ${font.weight};`,
    `  font-style: ${font.style};`,
    `  font-display: swap;`,
    `  unicode-range: ${font.unicodeRange};`,
    ...(font.features ? [`  font-feature-settings: ${font.features};`] : []),
    `}`,
  ]);
}

/**
 * @param {object} [options]
 * @param {(file: string) => string} [options.fontUrl] gives the address of a
 *   packaged font as the stylesheet must name it; it differs between
 *   browsers, see the build.
 */
export function buildCss({ fontUrl = (file) => file } = {}) {
  const rules = fontFaces(fontUrl);

  rules.push(
    // Base direction per marked block. `isolate` is the browser default for
    // block elements; stating it defeats first-strong (`plaintext`) handling
    // that would otherwise ignore the direction.
    `[${MARK.dir}="rtl"] { direction: rtl !important; unicode-bidi: isolate !important; }`,
    `[${MARK.dir}="ltr"] { direction: ltr !important; unicode-bidi: isolate !important; }`,

    // Only set where the page pinned the text to a physical side.
    `[${MARK.align}] { text-align: start !important; }`,

    // An item or a cell with left-to-right text only, in a list or a table
    // that reads right-to-left: its own signs stay on their sides ("C++"), and
    // it stays where the list or the table puts it.
    `[${MARK.plain}] { unicode-bidi: plaintext !important; }`,
    `[${MARK.plain}="right"] { text-align: right !important; }`,

    // Protected regions and web addresses stay left-to-right as one unit.
    `[${MARK.dir}] :is(${PROTECTED}), [${MARK.ltr}] { direction: ltr !important; unicode-bidi: isolate !important; }`,

    // Only set where the page indents a list or quotation on a physical side.
    `[${MARK.mirror}] {`,
    `  padding-inline-start: var(--readela-padding-start) !important;`,
    `  padding-inline-end: var(--readela-padding-end) !important;`,
    `  margin-inline-start: var(--readela-margin-start) !important;`,
    `  margin-inline-end: var(--readela-margin-end) !important;`,
    `  border-inline-start: var(--readela-border-start) !important;`,
    `  border-inline-end: var(--readela-border-end) !important;`,
    `}`,
  );

  // Readela Sans is for reading text. Code, keyboard input and mathematics
  // keep their fonts, and so do a unit the site presents as a whole and what
  // a site renders as inline code.
  const own = `${PROTECTED}, svg, [${MARK.unit}], [${MARK.token}]`;
  for (const font of FONT_CHOICES) {
    const { fontFamily, fontFamilyRtl } = resolveTypography({ font });
    if (fontFamily === null) continue;
    const chosen = `html[${MARK.font}="${font}"]`;
    const scope = `${chosen} [${MARK.top}]:not(pre)`;
    rules.push(
      `${scope}:not([${MARK.unit}]), ${scope}:not([${MARK.unit}]) :not(:is(${own}), :is(${own}) *) { font-family: var(${READING_FONT}, ${fontFamily}) !important; }`,
      // The fonts are those of the nearest block Readela gave a direction.
      // In one that reads right-to-left the space and the marks of a sentence
      // are the Arabic-script font's, so a sentence is shaped in one piece; a
      // web address in it, kept left-to-right as a unit, is whole in the
      // Latin font. Text Readela gave no direction is as it is declared.
      `${chosen} [${MARK.dir}="rtl"] { ${READING_FONT}: ${fontFamilyRtl}; }`,
      `${chosen} :is([${MARK.dir}="ltr"], [${MARK.ltr}]) { ${READING_FONT}: ${fontFamily}; }`,
      // A unit inside reading text would take the reading font from the text
      // around it; it is given the site's own font back.
      `${chosen} [${MARK.top}] [${MARK.unit}] { font-family: var(${SITE_PROPERTIES.font}) !important; }`,
    );
  }

  for (const size of SIZE_CHOICES) {
    const { scale } = resolveTypography({ size });
    if (scale === null) continue;
    rules.push(`html[${MARK.size}="${size}"] [${MARK.top}] { zoom: ${scale}; }`);
  }

  for (const spacing of SPACING_CHOICES) {
    const { lineHeight } = resolveTypography({ spacing });
    if (lineHeight === null) continue;
    const scope = `html[${MARK.spacing}="${spacing}"] [${MARK.top}]`;
    rules.push(
      `${scope}:not(${CONTAINERS}, pre), ${scope}:not(pre) :is(${TEXT_BLOCKS}) { line-height: ${lineHeight} !important; }`,
    );
  }

  rules.push(...widthRules(), ...themeRules(), ...markRules(), ...blockWidthRules(), ...rowRules());
  return `${rules.join("\n")}\n`;
}
