/**
 * Runs the original ui/src tests of the plugin host that this app uses unchanged. `ng test` cannot
 * run them, because they mock modules and spy on exports. scripts/substitutes.json applies here,
 * so the host gets the Angular views.
 * `pnpm exec vitest run --config src/app/shared/plugin-host/testing/source-tests.config.mjs`.
 */
import path from "node:path";
import { repoRoot } from "../../../../../scripts/import-graph.mjs";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = ["host", "host.message-bodies", "loader", "runtime", "settings-runtime"];

/** The substitute for `ng test` leaves out what cannot be spied on there. */
const originalGateway = {
  name: "original-gateway-fixture",
  enforce: "pre",
  resolveId: (id) =>
    id.endsWith("/gateway-store.test-support.ts")
      ? path.join(repoRoot, "ui/src/app/gateway-store.test-support.ts")
      : undefined,
};

export default {
  ...base,
  plugins: [originalGateway, ...base.plugins],
  test: {
    ...base.test,
    include: files.map((file) => `ui/src/plugins/control-ui-${file}.test.ts`),
  },
};
