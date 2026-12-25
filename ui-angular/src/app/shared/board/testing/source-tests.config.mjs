/**
 * Runs the original ui/src tests of the board against the components of this folder. The files in
 * `source` stand in for the Solid modules that the tests import: they make our components the
 * custom elements that the tests create. Run them with
 * `pnpm exec vitest run --config src/app/shared/board/testing/source-tests.config.mjs`.
 *
 * Not listed: the `*.browser.test.*` files, which need a browser, and
 * pages/chat/board-session-surface.test.tsx, whose Solid props the chat panel here does not have:
 * chat-board-panel.spec.ts has what it checks.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../scripts/import-graph.mjs";
import { compiledComponents } from "../../../docks/browser/testing/compile-components.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "components/board/board-document.test.ts",
  "components/board/board-report-visibility.test.ts",
  "components/board/board-view-page-chrome.test.ts",
  "components/board/board-view-retention.test.ts",
  "components/board/board-view-sizing.test.ts",
  "components/board/board-view.test.ts",
  "components/board/board-widget-cell-mcp-app.test.tsx",
  "components/board/board-widget-cell-plugin.test.ts",
  "components/board/board-widget-frame.resilience.test.ts",
  "components/board/board-widget-frame.test.ts",
  "components/board/board-widget-locale.test.tsx",
  "components/board/core-board-widget.test.tsx",
  "lib/board/grid.test.ts",
  "lib/board/provider.test.ts",
  "lib/board/settings.test.ts",
  "lib/board/widget-bridge.test.ts",
  "lib/board/widget-sandbox-host.test.ts",
  "lib/board/widgets/browser.test.ts",
  "lib/board/widgets/index.test.ts",
  "lib/board/widgets/report.test.ts",
  "lib/board/widgets/session-progress.test.ts",
  "lib/board/widgets/website.test.ts",
  "plugins/control-ui-dashboard-loading.test.ts",
  "plugins/control-ui-dashboard.test.ts",
];

const source = path.join(repoRoot, "ui/src");
const folder = path.resolve(import.meta.dirname, "..");
const standIn = (name) => path.join(import.meta.dirname, "source", `${name}.ts`);
const elements = standIn("elements");
const views = standIn("views.component");
const routes = path.resolve(import.meta.dirname, "../../../core/bootstrap/testing");

const packages = new Set(["solid-js", "@solidjs/web", "@solidjs/testing-library"]);
const replaced = new Map(
  Object.entries({
    "components/board/board-document.tsx": standIn("document"),
    "components/board/board-view.tsx": standIn("board-view"),
    "components/board/board-widget-capabilities.solid.tsx": standIn("capabilities"),
    "components/board/board-widget-cell.solid.tsx": standIn("cell"),
    "components/board/core-board-widget.tsx": standIn("core-board-widget"),
    // cell-plugin counts the calls of these two, so it needs the modules that the cell imports.
    "components/board/board-mcp-app-lifecycle.ts": path.join(
      folder,
      "mcp-app/mcp-app-lifecycle.ts",
    ),
    "components/board/board-widget-frame.tsx": path.join(folder, "frame/widget-frame-owner.ts"),
    "app-routes.ts": path.join(routes, "app-routes-with-router.ts"),
    "components/mcp-app-view.tsx": standIn("mcp-app-view"),
    "components/mcp-app-view-owner.ts": standIn("mcp-app-view-owner"),
    "lib/board/widgets/browser.tsx": standIn("browser"),
    "lib/board/widgets/report.tsx": standIn("report"),
    "lib/board/widgets/session-progress.tsx": standIn("session-progress"),
    "lib/board/widgets/website.tsx": standIn("website"),
    "lib/toast-host.tsx": standIn("toast-host"),
    "plugins/control-ui-contributions.solid.tsx": elements,
    "plugins/control-ui-dashboard.tsx": standIn("dashboard"),
    "test-helpers/application-context.ts": elements,
    "test-helpers/mount-solid.ts": elements,
    "test-helpers/solid-settle.ts": elements,
  }).map(([file, target]) => [path.join(source, file), target]),
);
const frameSupport = path.join(source, "components/board/board-widget-frame.test-support.tsx");
const frameModules = new Set(
  ["components/board/board-widget-frame.tsx", "lib/reactive/projection.ts"].map((file) =>
    path.join(source, file),
  ),
);
/** Our modules that load a part which a test replaces. */
const ownModules = new Map([
  [
    path.join(folder, "widgets/report-widget.ts"),
    ["cell/core-board-widget.ts", standIn("lazy-report")],
  ],
  [
    path.join(folder, "plugin/plugin-session-board.ts"),
    ["plugin/plugin-session-dashboard.ts", standIn("dashboard-board")],
  ],
  [
    path.resolve(folder, "../mcp-app/view/mcp-app-view.ts"),
    ["../mcp-app/view/mcp-app-view.token.ts", standIn("lazy-mcp-app-view")],
  ],
]);

const graph = createImportGraph({ substitute: false });
const portedModules = {
  name: "ported-modules",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || id.startsWith("\0")) {
      return undefined;
    }
    if (packages.has(id)) {
      return elements;
    }
    const from = importer.split("?", 1)[0];
    if (from.startsWith(folder) || from.includes("/shared/mcp-app/")) {
      const own = id.startsWith(".") ? `${path.resolve(path.dirname(from), id)}.ts` : "";
      const [loader, target] = ownModules.get(own) ?? [];
      return loader && path.resolve(folder, loader) === from
        ? target
        : id.startsWith("@ui/components/mcp-app-view-owner")
          ? standIn("mcp-app-view-owner")
          : undefined;
    }
    if (path.isAbsolute(id)) {
      return undefined;
    }
    const target = graph.resolve(id, from);
    return from === frameSupport && frameModules.has(target)
      ? standIn("frame")
      : replaced.get(target);
  },
};

/** Names that src/app/shared has instead. What the tests expect stays as it is. */
const renamed = [
  ["openclaw-panel-loading-skeleton", "app-panel-loading-skeleton"],
  // Angular sets the two properties one by one, and the browser then writes them as one.
  [".lazy-view-error__action", "app-lazy-view-error button"],
  [".lazy-view-error", "app-lazy-view-error"],
  // Our menu keeps its rows only while it is open. Its button is what can be used again.
  [
    `querySelector<HTMLButtonElement>('[role="menuitem"]')?.disabled`,
    `querySelector<HTMLButtonElement>(".board-widget__menu-trigger")?.disabled`,
  ],
  // Every element has a title, and one that document.createElement makes must not set it itself.
  ['override title = "";', ""],
  // The button itself has the text of its tooltip.
  ["tooltip?.content", 'chip?.getAttribute("aria-description")'],
  ['toContain("grid-row: 1 / span 4")', 'toContain("grid-area: 1 / 1 / span 4")'],
];
const adaptedTests = {
  name: "adapted-tests",
  enforce: "pre",
  transform(code, id) {
    if (!id.startsWith(source) || !/\.test(?:-support)?\.tsx?$/u.test(id)) {
      return undefined;
    }
    const text = renamed.reduce((current, [from, to]) => current.replaceAll(from, to), code);
    return id.endsWith(".tsx")
      ? `import { h, Fragment } from ${JSON.stringify(elements)};${text.replaceAll("prop:", "")}`
      : text;
  },
};

export default {
  ...base,
  oxc: { jsx: { runtime: "classic", pragma: "h", pragmaFrag: "Fragment" } },
  plugins: [
    await compiledComponents([
      views,
      path.join(folder, "document/board-document.ts"),
      path.join(folder, "plugin/plugin-session-dashboard.ts"),
    ]),
    portedModules,
    adaptedTests,
    ...base.plugins,
  ],
  test: {
    ...base.test,
    setupFiles: [
      ...base.test.setupFiles,
      standIn("jsdom"),
      path.join(source, "test-helpers/dom.setup.ts"),
    ],
    include: files.map((file) => `ui/src/${file}`),
  },
};
