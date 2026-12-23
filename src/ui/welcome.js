// The page that opens once, after install: a look to start with, seen before
// it is used. What is picked is stored like any other choice of the reader's.

import { loadPreferences, savePreferences, watchPreferences } from "../browser/storage.js";
import { LOOKS } from "../core/index.js";
import { lookButtons, showLook } from "./looks.js";

const status = document.getElementById("status");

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

// Now, and whenever the popup changes them while this page is open.
watchPreferences(showLook);
