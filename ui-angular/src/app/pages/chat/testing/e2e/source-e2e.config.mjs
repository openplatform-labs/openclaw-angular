/**
 * Runs original browser tests of ui/src/e2e, unchanged, against a build of this app:
 *
 *     node mock/screens.mjs all <pictures> --path /chat --site <folder>   (makes the build)
 *     E2E_SITE=<folder>/build/browser E2E_FILES=chat-goal,new-session-page.places \
 *       pnpm exec vitest run --config src/app/pages/chat/testing/e2e/source-e2e.config.mjs
 *
 * Tests that start a real gateway, build the Solid UI or read its modules cannot run here. A test
 * that looks for an element of the Solid UI may fail without a defect: read it before a change.
 * Playwright is not a dependency, so a copy on this computer is used, as in mock/chromium.mjs.
 */
import os from "node:os";
import path from "node:path";
import {
  createImportGraph,
  isInstalled,
  projectRoot,
  repoRoot,
} from "../../../../../../scripts/import-graph.mjs";
import { playwright } from "./playwright.mjs";

const graph = createImportGraph();
const appEntry = path.join(projectRoot, "src/main.ts");
const MISSING = "\0missing-package:";
/** The one function of a package that is not installed here which the test helpers call. */
const WITH_TIMEOUT = `
  export function withTimeout(work, ms) {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("timed out after " + ms + " ms")), ms);
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }`;
// Pictures and reports of failed tests; the helpers would write them outside this package.
process.env.OPENCLAW_UI_E2E_DIAGNOSTIC_DIR ??= path.join(os.tmpdir(), "openclaw-ui-angular-e2e");

function repoSources() {
  return {
    name: "repo-sources",
    enforce: "pre",
    async resolveId(id, importer) {
      if (id === "playwright" || id === "playwright/test") {
        return { id: playwright.resolve(id), external: true };
      }
      if (!importer || id.startsWith("\0") || id.startsWith("node:") || path.isAbsolute(id)) {
        return undefined;
      }
      const from = importer.split("?", 1)[0];
      if (from.includes("/node_modules/")) return undefined;
      const [specifier, query] = id.split("?");
      const target = graph.resolve(specifier, from);
      if (target) return query ? `${target}?${query}` : target;
      if (specifier.startsWith(".")) return undefined;
      const resolved = await this.resolve(id, appEntry, { skipSelf: true });
      return resolved ?? (isInstalled(specifier) ? undefined : MISSING + specifier);
    },
    load(id) {
      if (id === `${MISSING}@openclaw/fs-safe/advanced`) return WITH_TIMEOUT;
      return id.startsWith(MISSING) ? "export {};" : undefined;
    },
  };
}

const wanted = (process.env.E2E_FILES ?? "").split(",").filter(Boolean);
if (wanted.length === 0) throw new Error("E2E_FILES names the files of ui/src/e2e to run.");

export default {
  root: repoRoot,
  cacheDir: path.join(os.tmpdir(), "openclaw-ui-angular-source-e2e"),
  plugins: [repoSources()],
  server: { fs: { strict: false }, watch: null },
  test: {
    environment: "node",
    pool: "forks",
    isolate: true,
    maxWorkers: Number(process.env.E2E_WORKERS ?? 2),
    fsModuleCache: false,
    testTimeout: Number(process.env.E2E_TIMEOUT ?? 60_000),
    hookTimeout: 60_000,
    expect: { poll: { interval: 100, timeout: 15_000 } },
    globalSetup: [path.join(import.meta.dirname, "source-e2e.global-setup.mjs")],
    setupFiles: [path.join(import.meta.dirname, "source-e2e.setup.mjs")],
    include: wanted.map((name) =>
      name.includes("/") ? name : `ui/src/e2e/${name}.e2e.test.ts`,
    ),
    exclude: ["**/*.real-gateway.e2e.test.ts", "**/*.production.e2e.test.ts"],
  },
};
