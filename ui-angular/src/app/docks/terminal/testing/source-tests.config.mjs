/**
 * Runs the original ui/src tests of the terminal against the logic of this folder.
 * test-panel.component.ts draws the panel. The tests put a double in the place of
 * terminal-runtime.ts; @openclaw/libterminal is the real one. Run them with
 * `pnpm test:source:terminal`.
 *
 * Not listed: terminal-panel-viewport.browser.test.ts, which needs a browser: browser/ has it, with
 * the terminal tests of ui/src/e2e. terminal-panel-resize.test.ts reads the listener records of the
 * test environment of ui/src; terminal-panel.spec.ts has that one.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "terminal-connection",
  "terminal-controller-lifecycle",
  "terminal-file-upload",
  "terminal-panel",
  "terminal-panel-fonts",
  "terminal-panel-handoff",
  "terminal-panel-hosted-tabs",
  "terminal-panel-reconnect",
  "terminal-panel-restore",
  "terminal-panel-suppression",
  "terminal-pending-actions",
  "terminal-task-queue",
];

/** terminal-panel.spec.ts has these. */
const elsewhere = [
  // They mount the panel with Solid.
  "activates a Solid terminal when its detached container connects later",
  "shows the embedded desktop session picker initially and preserves its dismissal",
  "shows the terminal an agent requested before the embedded panel mounted",
  // It looks for the dialog element of ui/src.
  "keeps a live terminal after cancel confirmation",
];

const folder = path.resolve(import.meta.dirname, "..");
const element = path.join(import.meta.dirname, "source-panel-element.ts");
const solid = path.join(import.meta.dirname, "source-solid.ts");
const source = (file) => path.join(repoRoot, "ui/src", file);
const ported = new Map([
  [source("components/terminal/terminal-panel-registration.tsx"), element],
  [source("test-helpers/application-context.ts"), element],
  [source("components/terminal/terminal-panel-upload.ts"), path.join(folder, "panel-upload.ts")],
  // scripts/substitutes.json already leads mount-solid.ts to the one of the link reader.
  [path.join(folder, "../link-reader/testing/mount-solid.ts"), solid],
  [source("test-helpers/solid-settle.ts"), solid],
]);

const graph = createImportGraph();
const portedModules = {
  name: "ported-modules",
  enforce: "pre",
  resolveId(id, importer) {
    return importer && !id.startsWith("\0") && !path.isAbsolute(id)
      ? ported.get(graph.resolve(id, importer.split("?", 1)[0]))
      : undefined;
  },
};

export default {
  ...base,
  plugins: [portedModules, ...base.plugins],
  // No tsconfig includes test-panel.component.ts, so the compiler does not find this there.
  oxc: { decorator: { legacy: true } },
  test: {
    ...base.test,
    css: { include: [/terminal-panel\.css/u] },
    include: files.map((file) => `ui/src/components/terminal/${file}.test.ts`),
    testNamePattern: new RegExp(`^(?!.*(?:${elsewhere.join("|")}))`, "u"),
  },
};
