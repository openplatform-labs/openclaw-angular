/**
 * Runs the original ui/src test of the assistant panel against the components of this folder. Run it
 * with `pnpm exec vitest run --config src/app/docks/assistant/testing/source-tests.config.mjs`.
 *
 * As in ui/src, a double takes the place of Home. home/home-session.spec.ts has the tests of Home.
 * The divider and the mascot have no properties and events of a Solid element, so `adapted` uses
 * the keyboard and the input instead; what the test expects stays as it is. A component does not
 * outlive its element, so Home that comes back with it is opened again: a restored Home would first
 * wait for the chat of the page.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";
import { compiledComponents } from "../../browser/testing/compile-components.mjs";

const folder = path.resolve(import.meta.dirname, "..");
const element = path.join(import.meta.dirname, "source-panel-element.ts");
const homeDouble = path.join(import.meta.dirname, "home-session-double.ts");
const replaced = new Map([
  [path.join(folder, "home/home-session.ts"), homeDouble],
  ...[
    "components/assistant-panel-solid.tsx",
    "components/assistant-panel-content-solid.tsx",
    "pages/custodian/custodian-page.tsx",
    "test-helpers/application-context.ts",
  ].map((file) => [path.join(repoRoot, "ui/src", file), element]),
]);

const graph = createImportGraph({ substitute: false });
const replacedModules = {
  name: "replaced-modules",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || id.startsWith("\0") || path.isAbsolute(id)) {
      return undefined;
    }
    return replaced.get(graph.resolve(id, importer.split("?", 1)[0]));
  },
};

const test = path.join(repoRoot, "ui/src/components/assistant-panel.test.ts");
const adapted = [
  [".assistant-panel-resizer--right", ".assistant-panel-resizer app-resizable-divider"],
  [
    'new CustomEvent("resize", { detail: { splitRatio: 0.1 } })',
    'new KeyboardEvent("keydown", { key: "Home" })',
  ],
  [
    'await refreshAgents("/projects/reconnected");',
    `await toggle(panel, HOME_PANEL_TOGGLE_EVENT, { open: true });
      await refreshAgents("/projects/reconnected");`,
  ],
];
const adaptedTest = {
  name: "adapted-test",
  enforce: "pre",
  transform: (code, id) =>
    id.split("?", 1)[0] === test
      ? adapted.reduce((text, [from, to]) => text.replaceAll(from, to), code)
      : undefined,
};

export default {
  ...base,
  plugins: [
    await compiledComponents([
      path.join(folder, "assistant-panel-host.ts"),
      path.join(folder, "assistant-panel-content.ts"),
      homeDouble,
    ]),
    replacedModules,
    adaptedTest,
    ...base.plugins,
  ],
  test: { ...base.test, include: ["ui/src/components/assistant-panel.test.ts"] },
};
