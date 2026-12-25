/**
 * Runs the original ui/src tests of the conversation with the custodian. Its store is used
 * unchanged, with the substitutes of this package.
 * `pnpm exec vitest run --config src/app/pages/custodian/surface/testing/source-tests.config.mjs`.
 *
 * Not listed: custodian-auto-setup.test.ts, which looks for the elements of the Solid page.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../../scripts/import-graph.mjs";
import base from "../../../chat/send-engine/testing/source-tests.config.mjs";

/** custodian-page.test-harness.ts imports both to mount the page, which the store does not need. */
const source = (file) => path.join(repoRoot, "ui/src", file);
const NO_PAGE = "\0no-page";
const NO_PROVIDER = "\0no-provider";
const replaced = new Map([
  [source("pages/custodian/custodian-page.tsx"), NO_PAGE],
  [source("test-helpers/application-context.ts"), NO_PROVIDER],
]);
const modules = {
  [NO_PAGE]: "export {};",
  [NO_PROVIDER]: `export * from ${JSON.stringify(source("test-helpers/application-context-fixtures.ts"))};`,
};
const graph = createImportGraph();
const withoutPage = {
  name: "without-page",
  enforce: "pre",
  resolveId: (id, importer) =>
    importer && !id.startsWith("\0") && !importer.startsWith("\0") && !path.isAbsolute(id)
      ? replaced.get(graph.resolve(id, importer.split("?", 1)[0]))
      : undefined,
  load: (id) => modules[id],
};

export default {
  ...base,
  plugins: [withoutPage, ...base.plugins],
  test: {
    ...base.test,
    include: ["ui/src/pages/custodian/custodian-session-store.test.ts"],
  },
};
