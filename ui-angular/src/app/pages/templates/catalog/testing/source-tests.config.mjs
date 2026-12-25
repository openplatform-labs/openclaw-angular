/**
 * Runs the original ui/src tests of an Add that was admitted: lost replies, Retry setup, and what
 * the user wrote meanwhile. source-page.ts stands in for the Solid page and its helpers.
 * `pnpm exec vitest run --config src/app/pages/templates/catalog/testing/source-tests.config.mjs`.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../../scripts/import-graph.mjs";
import base from "../../../chat/send-engine/testing/source-tests.config.mjs";

const page = path.join(import.meta.dirname, "source-page.ts");
const test = path.join(repoRoot, "ui/src/pages/agents-home/templates-admission.test.ts");
const replaced = new Set([
  path.join(repoRoot, "ui/src/pages/agents-home/agents-home-page.test-helpers.ts"),
  path.join(repoRoot, "ui/src/pages/new-session/creation-composer-render.tsx"),
  // scripts/substitutes.json already leads test-helpers/mount-solid.ts there.
  path.resolve(import.meta.dirname, "../../../../docks/link-reader/testing/mount-solid.ts"),
]);
const graph = createImportGraph();
const sourcePage = {
  name: "source-page",
  enforce: "pre",
  resolveId: (id, importer) =>
    importer?.split("?", 1)[0] === test &&
    (id === "solid-js" || replaced.has(graph.resolve(id, test)))
      ? page
      : undefined,
};

export default {
  ...base,
  plugins: [sourcePage, ...base.plugins],
  // The fixture has components, and vitest does not read the tsconfig that turns decorators on.
  oxc: { decorator: { legacy: true } },
  test: { ...base.test, include: [path.relative(repoRoot, test)] },
};
