// Access to the sites a reader turns on (today Gemini).
//
// A site named in the manifest under `optional_host_permissions` is one
// Readela does not reach until the reader allows it: the browser asks, and
// keeps the answer. The content script for such a site is registered when
// Readela is installed or updated, and again when access is given; the browser
// runs it there only while the access is given.

import { api } from "./api.js";

const SCRIPT = "optional-sites";

/** The site the reader is asked about, by the name of its adapter. */
export const OPTIONAL_SITE = "gemini";

const optionalSites = () => ({ origins: api.runtime.getManifest().optional_host_permissions });

/** Whether the reader has allowed the optional sites. */
export async function hasAccess() {
  try {
    return await api.permissions.contains(optionalSites());
  } catch {
    return false;
  }
}

/**
 * Ask the browser to ask the reader. It does so only in answer to a press,
 * so this has to be the first thing done for one.
 *
 * @returns {Promise<boolean>} whether the reader allowed it
 */
export async function requestAccess() {
  try {
    return await api.permissions.request(optionalSites());
  } catch {
    return false;
  }
}

/** Give the access back. Open pages follow the stored switch, see the background component. */
export async function dropAccess() {
  try {
    return await api.permissions.remove(optionalSites());
  } catch {
    return false;
  }
}

/** Register the content script for the optional sites, as the manifest describes it for the others. */
export async function registerOptionalSites() {
  const { js, css, run_at: runAt } = api.runtime.getManifest().content_scripts[0];
  // Firefox gives these files with their whole address and takes only their path.
  const paths = (files) => files.map((file) => new URL(file, api.runtime.getURL("/")).pathname.slice(1));
  const script = { id: SCRIPT, matches: optionalSites().origins, js: paths(js), css: paths(css), runAt };
  const known = await api.scripting.getRegisteredContentScripts({ ids: [SCRIPT] });
  await (known.length > 0 ? api.scripting.updateContentScripts([script]) : api.scripting.registerContentScripts([script]));
}
