// The page that opens once, after install: a look to start with, seen before
// it is used. What is picked is stored like any other choice of the reader's.

import { hasAccess, requestAccess } from "../browser/access.js";
import { loadPreferences, savePreferences, watchPreferences } from "../browser/storage.js";
import { LOOKS } from "../core/index.js";
import { lookButtons, showLook } from "./looks.js";

const status = document.getElementById("status");
const allowGemini = document.getElementById("gemini-allow");
const openGemini = document.getElementById("gemini-link");

for (const button of lookButtons()) {
  button.addEventListener("click", async () => {
    try {
      const preferences = { ...(await loadPreferences()), ...LOOKS[button.dataset.look] };
      showLook(preferences);
      await savePreferences(preferences);
      status.textContent = "";
    } catch {
      status.textContent = "Could not save your choice.";
    }
  });
}

// Gemini is a site the reader allows separately: the browser asks, in answer
// to the press, and a link to it takes the button's place.
function showGemini(allowed) {
  allowGemini.hidden = allowed;
  openGemini.hidden = !allowed;
}
allowGemini.addEventListener("click", async () => {
  await requestAccess();
  showGemini(await hasAccess());
  if (!openGemini.hidden) openGemini.focus();
});
hasAccess().then(showGemini);

// Now, and whenever the popup changes them while this page is open.
watchPreferences(showLook);
