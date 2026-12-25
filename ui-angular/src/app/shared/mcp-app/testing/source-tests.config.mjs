/**
 * Runs the original ui/src tests of a running app against `<mcp-app-view>` and the panel of this
 * folder, and those of the bridge against the MCP packages. Run them with
 * `pnpm test:source:mcp-app`.
 *
 * One test of mcp-app-view.test.ts is left out by name: it draws the whole chat pane inside the
 * Apps page of ui/src. testing/browser/ has it, and mcp-app-view.browser.test.ts, for the built app.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../scripts/import-graph.mjs";
import { compiledComponents } from "../../../docks/browser/testing/compile-components.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "mcp-app-bridge",
  "mcp-app-bridge.cursor",
  "mcp-app-frame",
  "mcp-app-theme",
  "mcp-app-view",
  "mcp-app-view-lifecycle",
  "mcp-app-view-resize",
  "mcp-app-view-sizing",
];

const source = path.join(repoRoot, "ui/src");
const folder = path.resolve(import.meta.dirname, "..");
const view = path.join(import.meta.dirname, "source-view.ts");
const replaced = new Map([
  ["solid-js", view],
  ...[
    "components/mcp-app-confirm-solid.tsx",
    "components/mcp-app-view.tsx",
    "components/solid/mcp-app-panel.tsx",
    "test-helpers/mount-solid.ts",
    "test-helpers/solid-application-context.tsx",
    "test-helpers/solid-settle.ts",
  ].map((file) => [path.join(source, file), view]),
]);

const graph = createImportGraph({ substitute: false });
const originalModules = {
  name: "original-modules",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || id.startsWith("\0") || path.isAbsolute(id)) {
      return undefined;
    }
    const target = graph.resolve(id, importer.split("?", 1)[0]);
    return replaced.get(id) ?? replaced.get(target);
  },
};

export default {
  ...base,
  plugins: [
    await compiledComponents([
      path.join(folder, "view/mcp-app-view.ts"),
      path.join(folder, "panel/mcp-app-panel.ts"),
    ]),
    originalModules,
    ...base.plugins,
  ],
  test: {
    ...base.test,
    testNamePattern: /^(?!.*Apps page).*$/u,
    include: files.map((file) => `ui/src/components/${file}.test.ts`),
  },
};
