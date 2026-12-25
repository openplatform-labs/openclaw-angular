/**
 * Runs the original ui/src tests of the start: the message box of the boot frame, the connection
 * that opens before the app, sw.js and its update, and the tab icon with a status. They mock modules
 * or run sw.js in a Node context, which `ng test` cannot do. Run them with `pnpm test:source:start`.
 */
import path from "node:path";
import { projectRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "boot-composer",
  "control-ui-favicon-artwork",
  "control-ui-favicon-status",
  "early-gateway",
  "service-worker-cache",
  "service-worker-history",
  "service-worker-lifecycle",
  "service-worker-refresh.runtime",
  "stale-chunk-reload",
];

/** The substitute for app-routes.ts has no router. */
const routerForFixtures = {
  name: "router-for-fixtures",
  enforce: "pre",
  resolveId: (id, importer) =>
    id.endsWith("/app-routes.ts") && importer?.endsWith("/test-helpers/app-sidebar.ts")
      ? path.join(import.meta.dirname, "app-routes-with-router.ts")
      : undefined,
};

/** early-gateway.spec.ts has them: they compose the application, which is Angular here. */
const NEEDS_APPLICATION = [
  "prepares credentials once at adoption before starting New",
  "closes the New connection when stop wins startup",
  "rejects preconnection when the document URL changes before adoption",
];

/** early-gateway.test.ts opens the entry of the app, which is ours. */
const ownEntry = {
  name: "own-entry",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer?.endsWith("/early-gateway.test.ts")) {
      return undefined;
    }
    const own = /^\.\.\/(main(?:\.runtime)?\.ts)$/u.exec(id)?.[1];
    if (own) {
      return path.join(projectRoot, "src", own);
    }
    return id === "./bootstrap.ts" ? "\0application" : undefined;
  },
  load: (id) =>
    id === "\0application" ? "export const bootstrapApplication = undefined;" : undefined,
};

export default {
  ...base,
  plugins: [ownEntry, routerForFixtures, ...base.plugins],
  test: {
    ...base.test,
    include: files.map((file) => `ui/src/app/${file}.test.ts`),
    testNamePattern: new RegExp(`^(?!.*(?:${NEEDS_APPLICATION.join("|")})$)`, "u"),
  },
};
