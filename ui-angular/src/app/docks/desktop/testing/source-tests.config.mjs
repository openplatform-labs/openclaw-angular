/**
 * Runs desktop-client.test.ts of ui/src, which `ng test` cannot run because it puts a double in the
 * place of @novnc/novnc. The client is the original; the keyboard for software keyboards is the one
 * of this folder. Run it with `pnpm test:source:desktop`. browser/desktop.mjs has the real package.
 */
import path from "node:path";
import { createImportGraph, projectRoot, repoRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const graph = createImportGraph();
const solid = path.join(projectRoot, "src/app/pages/chat/route-page/testing/solid-shim.ts");
const originalKeyboard = path.join(
  repoRoot,
  "ui/src/components/desktop/desktop-mobile-keyboard.ts",
);
const keyboard = path.resolve(import.meta.dirname, "../desktop-mobile-keyboard.ts");

const portedModules = {
  name: "ported-modules",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || id.startsWith("\0") || path.isAbsolute(id)) {
      return undefined;
    }
    if (id === "solid-js") {
      return solid;
    }
    return graph.resolve(id, importer.split("?", 1)[0]) === originalKeyboard ? keyboard : undefined;
  },
};

export default {
  ...base,
  plugins: [portedModules, ...base.plugins],
  test: { ...base.test, include: ["ui/src/components/desktop/desktop-client.test.ts"] },
};
