/**
 * Runs the original ui/src tests of the browser panel against the components of this folder, which
 * compile-components.mjs compiles first. Run them with
 * `pnpm exec vitest run --config src/app/docks/browser/testing/source-tests.config.mjs`.
 *
 * The tests look for some elements by a name that they do not have in src/app/shared. `renamed`
 * lists those; what the tests expect of the elements stays as it is.
 *
 * Not listed: the four `*.browser.test.ts`, which need a browser, and browser-document.test.tsx,
 * which mounts the window of /focus/browser with Solid: focus-browser.spec.ts has that one.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";
import { compiledComponents } from "./compile-components.mjs";

const files = [
  "browser-annotation",
  "browser-client",
  "browser-favicon-script",
  "browser-panel",
  "browser-panel-control",
  "browser-panel-controller",
  "browser-panel-controller-annotation",
  "browser-panel-controller-input",
  "browser-panel-controller-viewport-sync",
  "browser-panel-dashboard",
  "browser-panel-download",
  "browser-panel-feedback",
  "browser-panel-native",
  "browser-panel-native-lifecycle",
  "browser-panel-operation-ownership",
  "browser-panel-route",
  "browser-panel-start",
  "browser-panel-stream",
  "browser-panel-surface",
  "browser-panel-toolbar",
  "browser-panel-touch-input",
  "browser-screencast-client",
];

const folder = path.resolve(import.meta.dirname, "..");
const element = path.join(import.meta.dirname, "source-panel-element.ts");
const ported = new Set(
  [
    "components/browser/browser-panel-registration.tsx",
    "components/browser/browser-panel-render.tsx",
    "test-helpers/application-context.ts",
    "test-helpers/mount-solid.ts",
    "test-helpers/solid-settle.ts",
  ].map((file) => path.join(repoRoot, "ui/src", file)),
);
const portedPackages = new Set(["solid-js", "@solidjs/testing-library"]);

// The files as ui/src has them: scripts/substitutes.json may name others for some of them.
const graph = createImportGraph({ substitute: false });
const portedModules = {
  name: "ported-modules",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || id.startsWith("\0") || path.isAbsolute(id)) {
      return undefined;
    }
    const target = graph.resolve(id, importer.split("?", 1)[0]);
    return portedPackages.has(id) || ported.has(target) ? element : undefined;
  },
};

const tests = path.join(repoRoot, "ui/src/components/browser") + path.sep;
const renamed = [
  ["openclaw-panel-loading-skeleton", "app-panel-loading-skeleton"],
  [".empty-state__description", "app-panel-empty-state p"],
  [".empty-state__title", "app-panel-empty-state strong"],
  [".empty-state button", "app-panel-empty-state button"],
  // The first element of a note is its icon.
  ["alert?.firstElementChild?.", 'alert?.querySelector(".content > div")?.'],
  // The label of a menu row has spaces around it.
  ["label: disabled.textContent,", "label: disabled.textContent.trim(),"],
];
const renamedElements = {
  name: "renamed-elements",
  enforce: "pre",
  transform: (code, id) =>
    id.startsWith(tests) && id.endsWith(".test.ts")
      ? renamed.reduce((text, [from, to]) => text.replaceAll(from, to), code)
      : undefined,
};

export default {
  ...base,
  plugins: [
    await compiledComponents([
      path.join(folder, "browser-panel-host.ts"),
      path.join(import.meta.dirname, "test-chrome.component.ts"),
    ]),
    portedModules,
    renamedElements,
    ...base.plugins,
  ],
  test: {
    ...base.test,
    setupFiles: [...base.test.setupFiles, path.join(import.meta.dirname, "object-url.ts")],
    include: files.map((file) => `ui/src/components/browser/${file}.test.ts`),
  },
};
