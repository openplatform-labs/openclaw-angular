import fs from "node:fs";
import path from "node:path";
import { projectRoot, repoRoot } from "../scripts/import-graph.mjs";
import { runRepoScript } from "../scripts/prepare/bundle-script.mjs";

const CONFIG = path.join(repoRoot, "ui/vite.config.ts");
const REQUIRE = "createRequire(import.meta.url)";
const OPTIONAL_ASSETS = "../scripts/lib/control-ui-optional-assets.ts";
/** What the original keeps to itself, and what this build needs of the modules it imports. */
const EXPORTS = `
export { compactControlUiDocument, controlUiBuildIdentityHtml, controlUiSocialCardPlugin };
export { inlineControlUiStatusSidebar, CONTROL_UI_THEME_BOOT };
export { setOptionalAssets } from "${OPTIONAL_ASSETS}";
export {
  CONTROL_UI_ROUTE_PRELOAD_ATTRIBUTE,
  selectControlUiRoutePreloads,
} from "../src/gateway/control-ui-route-preloads.ts";
export { inspectControlUiRootAssets } from "../src/infra/control-ui-assets.ts";
// The two modules that the original asks Vite to load.
import * as appRoutePaths from "./src/app-route-paths.ts";
import * as controlUiCsp from "../src/gateway/control-ui-csp.ts";
import { repoModules } from "vite";
repoModules.set(path.join(here, "src/app-route-paths.ts"), appRoutePaths);
repoModules.set(path.join(repoRoot, "src/gateway/control-ui-csp.ts"), controlUiCsp);
`;
/** A package that is not installed, with the few functions that are used here. */
const partOf = (name, source) => `
  const part = (() => { ${source} })();
  module.exports = new Proxy(part, {
    get(target, key) {
      if (key in target || key === "__esModule" || typeof key === "symbol") return target[key];
      throw new Error(${JSON.stringify(`${name}: `)} + key + " is not part of original-build.mjs");
    },
  });`;
const REPLACE = {
  vite: partOf(
    "vite",
    `const repoModules = new Map();
     const runnerImport = async (file) => {
       if (!repoModules.has(file)) throw new Error(file + " is unknown to original-build.mjs");
       return { module: repoModules.get(file), dependencies: [] };
     };
     return { repoModules, runnerImport };`,
  ),
  // For the check that the gateway makes before it serves a build. The files are our own.
  "@openclaw/fs-safe/errors": partOf(
    "@openclaw/fs-safe/errors",
    `class FsSafeError extends Error {}
     return { FsSafeError };`,
  ),
  "@openclaw/fs-safe/advanced": partOf(
    "@openclaw/fs-safe/advanced",
    `const fs = process.getBuiltinModule("node:fs");
     const openRootFileSync = ({ absolutePath }) => {
       try {
         return { ok: true, fd: fs.openSync(absolutePath, "r") };
       } catch (error) {
         return { ok: false, reason: "path", error };
       }
     };
     const readFileDescriptorBoundedSync = (fd, maxBytes) => {
       const { size } = fs.fstatSync(fd);
       if (size > maxBytes) throw new RangeError("File exceeds " + maxBytes + " bytes");
       return fs.readFileSync(fd);
     };
     return { openRootFileSync, readFileDescriptorBoundedSync };`,
  ),
  // The original knows languages, formulas and diagrams by their file names, which differ here.
  [OPTIONAL_ASSETS]: `
    let optional = new Set();
    export const setOptionalAssets = (files) => { optional = new Set(files); };
    export const isControlUiOptionalAsset = (file) => optional.has(file);`,
  // Only makes the .gz files. The package is not installed; zlib writes them a little larger.
  libdeflate: `
    import { gzipSync } from "node:zlib";
    export const gzip = (body) => gzipSync(body, { level: 9 });`,
};

let loaded;

async function load() {
  const parent = path.join(projectRoot, "tmp");
  fs.mkdirSync(parent, { recursive: true });
  // Inside ui-angular, where the bundle finds its packages, and one for each process.
  const output = fs.mkdtempSync(path.join(parent, "original-build-"));
  try {
    return await runRepoScript({
      entry: CONFIG,
      name: "vite-config",
      output,
      replace: REPLACE,
      keepSourceUrls: true,
      editEntry: (text) => {
        if (!text.includes(REQUIRE)) {
          throw new Error(`${CONFIG} no longer finds its packages with ${REQUIRE}.`);
        }
        const packages = JSON.stringify(path.join(projectRoot, "package.json"));
        return text.replace(REQUIRE, `createRequire(${packages})`) + EXPORTS;
      },
    });
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
}

/**
 * The functions of ui/vite.config.ts that give the original build its identity, its service worker
 * and its compressed files. They run unchanged, so both builds follow the same rules.
 */
export function loadOriginalBuild() {
  loaded ??= load();
  return loaded;
}
