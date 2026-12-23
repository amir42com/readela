// Reading themes: the colours Readela gives a reading surface.
//
// Portable: plain data and arithmetic. The values were chosen by the contrast
// calculation below and are held to it by the tests: primary reading text is
// at least 10:1 against every surface it can sit on.

/**
 * surface        the reading surface behind a response
 * text           primary reading text
 * muted          secondary reading text: list markers, captions, small and struck text
 * link           links in the text (also underlined, never colour alone)
 * rule           table lines and separators: 3:1 or better against the surface
 *                and against a header cell
 * quote          the bar of a quotation
 * code           background of inline code, keyboard and sample text;
 *                codeText is its text and codeLine the line around it. One
 *                family on both themes and every site: the text at 7:1 or
 *                better on its ground, the line at 3:1 or better against
 *                the surface, the ground tinted away from the surface
 * head           background of table header cells
 * selection      background of selected text; selectionText is its text
 * mark           the ribbon of the saved place; markTint is the saved block's background
 */
export const THEMES = Object.freeze({
  paper: Object.freeze({
    surface: "#F5EFE2",
    text: "#24201B",
    muted: "#4F473C",
    link: "#1A456F",
    rule: "#8C816B",
    quote: "#7D6F59",
    code: "#D9E6DA",
    codeText: "#08453C",
    codeLine: "#5F8676",
    head: "#ECE5D5",
    selection: "#F0D49A",
    selectionText: "#24201B",
    mark: "#B24A14",
    markTint: "#F8E7D2",
  }),
  night: Object.freeze({
    surface: "#24211E",
    text: "#ECE5D8",
    muted: "#C4BBAC",
    link: "#E8BC7C",
    rule: "#7E7568",
    quote: "#9A8E7C",
    code: "#1D3B37",
    codeText: "#8FE8D2",
    codeLine: "#468378",
    head: "#2E2A26",
    selection: "#54401E",
    selectionText: "#F6EFE2",
    mark: "#F2914A",
    markTint: "#33291F",
  }),
});

/**
 * The saved place where Readela controls no surface. The sign is a mid-tone
 * that stays at least 3:1 against light and dark pages alike; the tint is
 * translucent so the text of the page keeps its contrast.
 */
export const PAGE_MARK = Object.freeze({ mark: "#D9642B", markTint: "rgba(217, 100, 43, 0.12)" });

/** Relative luminance of a `#RRGGBB` colour (WCAG 2). */
export function relativeLuminance(colour) {
  const channel = (offset) => {
    const value = parseInt(colour.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Contrast ratio of two `#RRGGBB` colours (WCAG 2), from 1 to 21. */
export function contrastRatio(first, second) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * How opaque a colour is, from 0 (clear) to 1 (opaque), read from the text a
 * browser reports for it: `transparent`, `rgb(0, 0, 0)`, `rgba(0, 0, 0, 0)`,
 * `rgb(0 0 0 / 0.5)`, `color(srgb 1 1 1 / 5%)`, `oklab(0.2 0 0 / 0.5)`. Only
 * an alpha value decides: a colour whose last channel happens to be zero, such
 * as opaque black, is opaque. Anything not understood counts as opaque, so a
 * background is never mistaken for a gap.
 *
 * @param {string} colour
 * @returns {number}
 */
export function colourAlpha(colour) {
  const text = String(colour).trim().toLowerCase();
  if (text === "transparent") return 0;
  const inside = text.match(/^[a-z-]+\((.*)\)$/s)?.[1];
  if (inside === undefined) return 1;
  let alpha;
  if (inside.includes("/")) {
    alpha = inside.slice(inside.lastIndexOf("/") + 1).trim();
  } else {
    const parts = inside.split(",");
    if (parts.length !== 4) return 1;
    alpha = parts[3].trim();
  }
  if (alpha === "none") return 0;
  const value = alpha.endsWith("%") ? Number(alpha.slice(0, -1)) / 100 : Number(alpha);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}
