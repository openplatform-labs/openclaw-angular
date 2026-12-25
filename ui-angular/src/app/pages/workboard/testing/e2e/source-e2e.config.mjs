/**
 * Runs the browser tests of ui/src that need a built plugin, unchanged, against a build of this
 * app. See pages/chat/testing/e2e/source-e2e.config.mjs for E2E_SITE and E2E_FILES. The bundle of
 * a plugin comes from its published package, because the compiler for its source is not installed:
 *
 *     OPENCLAW_UI_PLUGIN_BUNDLES=<folder with workboard/> E2E_SITE=<folder>/build/browser \
 *       E2E_FILES=ui/src/pages/workboard/workboard.e2e.test.ts \
 *       pnpm exec vitest run --config src/app/pages/workboard/testing/e2e/source-e2e.config.mjs
 *
 * A test of something newer than the published bundle fails without a defect of the app.
 */
import path from "node:path";
import base from "../../../chat/testing/e2e/source-e2e.config.mjs";

const publishedPlugins = {
  name: "published-plugins",
  enforce: "pre",
  resolveId: (id) =>
    id.endsWith("/control-ui-plugin-fixture.ts")
      ? path.join(import.meta.dirname, "published-plugins.mjs")
      : undefined,
};

export default { ...base, plugins: [publishedPlugins, ...base.plugins] };
