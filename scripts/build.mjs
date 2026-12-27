// Builds one loadable extension directory per browser from the shared source:
//
//   dist/chrome/    load with chrome://extensions > Load unpacked; Microsoft
//                   Edge takes the same directory and the same archive
//   dist/firefox/   load with about:debugging > Load Temporary Add-on
//
// With --package it also writes evaluation archives to dist/packages/.
// The only difference between the two outputs is the manifest.

import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

import { BUNDLED_FONTS, FONT_LICENCES } from "../src/core/index.js";
import { buildCss, fontFaces } from "../src/page/style.js";
import { createZip } from "./lib/zip.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "src");
const dist = path.join(root, "dist");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const { version } = readJson(path.join(root, "package.json"));

const BROWSERS = ["chrome", "firefox"];

// How the content stylesheet names a packaged font. Chrome resolves a
// relative address in a content stylesheet against the page, so the address
// is spelled out with the extension's own identifier, which the browser fills
// in. Firefox resolves it against the stylesheet, inside the extension.
const FONT_URLS = {
  chrome: (file) => `chrome-extension://__MSG_@@extension_id__/${file}`,
  firefox: (file) => file,
};

async function buildFor(browser) {
  const output = path.join(dist, browser);
  rmSync(output, { recursive: true, force: true });

  // One classic script per entry: content scripts cannot be ES modules, and
  // the background component is one plain file in both browsers.
  // Output is left unminified so the shipped code stays inspectable.
  await build({
    entryPoints: {
      content: path.join(source, "content", "main.js"),
      background: path.join(source, "background", "main.js"),
      "popup/popup": path.join(source, "ui", "popup.js"),
      "welcome/welcome": path.join(source, "ui", "welcome.js"),
    },
    outdir: output,
    bundle: true,
    format: "iife",
    target: ["chrome121", "firefox140"],
    charset: "utf8",
    legalComments: "none",
    logLevel: "warning",
  });

  writeFileSync(path.join(output, "content.css"), buildCss({ fontUrl: FONT_URLS[browser] }));
  // The extension's own pages: the packaged fonts and what the pages share
  // stand before each page's own styles, in one file.
  const text = (file) => readFileSync(path.join(source, "ui", file), "utf8");
  const shared = `${fontFaces((file) => `../${file}`).join("\n")}\n\n${text("shared.css")}\n`;
  for (const name of ["popup", "welcome"]) {
    cpSync(path.join(source, "ui", `${name}.html`), path.join(output, name, `${name}.html`));
    writeFileSync(path.join(output, name, `${name}.css`), shared + text(`${name}.css`));
  }
  cpSync(path.join(source, "icons"), path.join(output, "icons"), { recursive: true });
  // The manifest description in each language a store page is written in.
  cpSync(path.join(source, "_locales"), path.join(output, "_locales"), { recursive: true });
  // The packaged fonts with their licences; the notes about them stay in the source.
  mkdirSync(path.join(output, "fonts"));
  for (const file of new Set([...BUNDLED_FONTS.map((font) => font.file), ...FONT_LICENCES])) {
    cpSync(path.join(source, file), path.join(output, file));
  }

  const manifest = {
    ...readJson(path.join(source, "manifest", "base.json")),
    version,
    ...readJson(path.join(source, "manifest", `${browser}.json`)),
  };
  writeFileSync(path.join(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return output;
}

function listFiles(directory, prefix = "") {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    const relative = prefix ? `${prefix}/${name}` : name;
    return statSync(full).isDirectory() ? listFiles(full, relative) : [{ name: relative, data: readFileSync(full) }];
  });
}

function packageFor(browser, directory) {
  const packages = path.join(dist, "packages");
  mkdirSync(packages, { recursive: true });
  const file = path.join(packages, `readela-${version}-${browser}.zip`);
  const archive = createZip(listFiles(directory));
  writeFileSync(file, archive);
  const digest = createHash("sha256").update(archive).digest("hex");
  console.log(`${path.relative(root, file)}  sha256 ${digest}`);
}

// What a page has to read before Readela can work, and what the popup has to.
// Past a limit the build fails: raise it knowingly, with the reason in the
// commit, or make the file smaller.
const SIZE_LIMITS = { "content.js": 100_000, "content.css": 20_000, "background.js": 15_000, "popup/popup.js": 35_000, "welcome/welcome.js": 25_000 };

function checkSizes(directory) {
  for (const [file, limit] of Object.entries(SIZE_LIMITS)) {
    const { size } = statSync(path.join(directory, file));
    if (size > limit) throw new Error(`${path.relative(root, path.join(directory, file))} is ${size} bytes, the limit is ${limit}`);
  }
}

const withPackages = process.argv.includes("--package");
for (const browser of BROWSERS) {
  const directory = await buildFor(browser);
  checkSizes(directory);
  console.log(`built ${path.relative(root, directory)}`);
  if (withPackages) packageFor(browser, directory);
}
