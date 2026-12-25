/**
 * Runs the original ui/src tests of the chat page and its routes that `ng test` cannot run, because
 * they mock modules or mount the page element. They run against the logic of this folder:
 * chat-page-element.ts draws the page. route-page-source.spec.ts runs the others. Run them with
 * `pnpm exec vitest run --config src/app/pages/chat/route-page/testing/source-tests.config.mjs`.
 *
 * Not listed, because they mount the real pane: chat-page-pending-retention,
 * chat-page-snapshot-custody and template-setup-composer.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../../scripts/import-graph.mjs";
import base from "../../send-engine/testing/source-tests.config.mjs";

const files = [
  "chat-page",
  "chat-page-attachment-handoff",
  "chat-page-close-route",
  "chat-page-draft-commit",
  "chat-page-navigation",
  "chat-page-pending-create",
  "chat-page-retained-sessions",
  "chat-page-session-refresh",
  "route-resolution",
  "session-prefetch",
  "session-prefetch-lifecycle",
  "session-prefetch-retirement",
  "split-drop-zone",
];

/** Tests that start the ui/src router or mount the Solid route view. Specs here have them. */
const elsewhere = [
  // chat-route-resolver.spec.ts
  "warm Home",
  // route-choices.spec.ts
  "labels ambiguous choices from the current roster",
  // chat-route-view.spec.ts
  "keeps early input accessible at",
  // chat-route-outlet.spec.ts
  "keeps the page and warm pane through the outlet's route adapter",
];

const folder = path.resolve(import.meta.dirname, "..");
const solid = path.join(import.meta.dirname, "solid-shim.ts");
const source = (file) => path.join(repoRoot, "ui/src/pages/chat", file);
const ported = new Map([
  [source("chat-page.tsx"), path.join(import.meta.dirname, "chat-page-element.ts")],
  [source("chat-page-pane-render.tsx"), path.join(folder, "chat-page-snapshot.ts")],
  [source("chat-drop-preview.tsx"), path.join(folder, "drop-preview.ts")],
  [source("session-prefetch.ts"), path.join(folder, "session-prefetch.ts")],
  // Only the tests that run elsewhere use these two.
  [source("route-view.tsx"), solid],
  [path.join(repoRoot, "ui/src/test-helpers/solid-application-context.tsx"), solid],
]);

const graph = createImportGraph();
const portedModules = {
  name: "ported-modules",
  enforce: "pre",
  resolveId(id, importer) {
    if (id === "solid-js") {
      return solid;
    }
    return importer && !id.startsWith("\0") && !path.isAbsolute(id)
      ? ported.get(graph.resolve(id, importer.split("?", 1)[0]))
      : undefined;
  },
};

export default {
  ...base,
  plugins: [portedModules, ...base.plugins],
  test: {
    ...base.test,
    include: files.map((file) => `ui/src/pages/chat/${file}.test.ts`),
    testNamePattern: new RegExp(`^(?!.*(?:${elsewhere.join("|")}))`, "u"),
  },
};
