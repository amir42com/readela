// The look buttons and the sample, as the popup and the page after install
// both show them.

import { lookOf } from "../core/index.js";

/** Show in the document what the preferences amount to: its colours, the look that is on, and the sample. */
export function showLook(preferences) {
  const root = document.documentElement;
  if (preferences.theme === "page") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", preferences.theme);

  const look = lookOf(preferences);
  for (const button of lookButtons()) button.setAttribute("aria-pressed", String(button.dataset.look === look));

  const sample = document.getElementById("sample");
  for (const aspect of ["font", "size", "spacing", "width"]) sample.dataset[aspect] = preferences[aspect];
  // The sample's two lines read as the direction setting would have them:
  // each its own way, or both one way. Original leaves them as a page would.
  const { direction } = preferences;
  for (const line of /** @type {NodeListOf<HTMLElement>} */ (sample.querySelectorAll("[data-sample]"))) {
    line.dir = direction === "auto" ? line.dataset.sample : direction === "page" ? "ltr" : direction;
  }
  return look;
}

/** @returns {HTMLButtonElement[]} */
export function lookButtons() {
  return [.../** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("button[data-look]"))];
}
