/**
 * Runs the original ui/src tests of the bridges to the native apps, which this project imports
 * unchanged, through the import graph and the substitutes of the build. From ui-angular:
 * `pnpm exec vitest run --config src/app/shell/native/testing/source-tests.config.mjs`.
 *
 * Solid is not installed. Its modules and the .tsx views are empty here.
 *
 * Not listed: native-link-menu.test.ts, whose view is Angular here (native-link-menu.spec.ts), and
 * native-command-boot.node.test.ts, which reads files of ui/ that this project does not serve.
 */
import path from "node:path";
import { createImportGraph, repoRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "native-bridge",
  "native-browser-bridge",
  "native-conversation-bridge",
  "native-device-settings",
  "native-gateway-auth.node",
  "native-gateway-health",
  "native-gateways",
  "native-link-routing",
  "native-link-routing.lazy",
  "native-nav-state",
  "native-notifications",
  "native-route-memory",
  "native-web-chrome",
  "native-window-drag",
];

/** They work a view. native-links.spec.ts has them, but for the card, which docks/link-reader has. */
const NEEDS_VIEW = [
  "loads the native menu only on demand and opens only the latest right-click while loading",
  "routes an active hovercard after duplicate bootstrap",
  "offers inline, external, and copy actions for an external link",
  "opens the panel menu action externally during Settings takeover and restores it afterward",
  "ignores a stale close callback after replacing the context menu",
  "mounts the menu in the active dialog overlay",
  "mounts the menu in the active modal overlay",
  "drags the connecting skeleton while leaving startup status text selectable",
];

const EMPTY = "\0solid-free:";
const graph = createImportGraph();
/** The base configuration replaces it. */
const toastHost = path.join(repoRoot, "ui/src/lib/toast-host.tsx");

const solidFree = {
  name: "solid-free",
  enforce: "pre",
  resolveId(id, importer) {
    if (/^(?:solid-js|@solidjs|@zag-js)(?:\/|$)/u.test(id)) {
      return EMPTY + id;
    }
    if (!importer || importer.startsWith("\0") || !id.startsWith(".")) {
      return undefined;
    }
    const target = graph.resolve(id.split("?")[0], importer.split("?", 1)[0]);
    return target?.endsWith(".tsx") && target !== toastHost ? EMPTY + target : undefined;
  },
  load(id) {
    return id.startsWith(EMPTY) ? "export {};" : undefined;
  },
};

export default {
  ...base,
  plugins: [solidFree, ...base.plugins],
  test: {
    ...base.test,
    include: files.map((file) => `ui/src/app/${file}.test.ts`),
    testNamePattern: new RegExp(`^(?!.*(?:${NEEDS_VIEW.join("|")})$)`, "u"),
  },
};
