/**
 * Runs the original ui/src tests that `ng test` cannot run, because they mock modules, spy on
 * exports or need Node built-ins. Modules load one by one here, through the same import graph and
 * substitutes as the build. Run them with `pnpm test:source:send`.
 *
 * chat-outbox-recovery-preload.test.ts is not listed: it checks that the Solid dialog element is
 * registered. chat-send-source.spec.ts runs the remaining files.
 */
import os from "node:os";
import path from "node:path";
import {
  createImportGraph,
  isInstalled,
  projectRoot,
  repoRoot,
} from "../../../../../../scripts/import-graph.mjs";

const files = [
  "chat-outbox-command-loading",
  "chat-outbox-reconnect",
  "chat-outbox-reload",
  "chat-send",
  "chat-send-attachment-admission",
  "chat-send-detached-deadline",
  "chat-send-detached-recovery.node",
  "chat-send-handoff",
  "chat-send-preparation",
  "chat-send-submit",
  "outbox-blob-recovery",
  "outbox-legacy-account",
  "outbox-payloads",
  "outbox-payloads.loading",
];

/**
 * Gateway packages that ui-angular does not have. chat-send.test.ts uses one Gateway function, and
 * its imports reach the server logger, which only needs a class to extend.
 */
const MISSING = "\0missing-package:";
const missingPackage = (specifier) =>
  specifier === "tslog" ? "export class Logger {}" : "export {};";
const graph = createImportGraph();
const appEntry = path.join(projectRoot, "src/main.ts");
const solidToastHost = path.join(repoRoot, "ui/src/lib/toast-host.tsx");

function repoSources() {
  return {
    name: "repo-sources",
    enforce: "pre",
    async resolveId(id, importer) {
      if (!importer || id.startsWith("\0") || id.startsWith("node:") || path.isAbsolute(id)) {
        return undefined;
      }
      const from = importer.split("?", 1)[0];
      if (from.includes("/node_modules/")) {
        return undefined;
      }
      const [specifier, query] = id.split("?");
      const target = graph.resolve(specifier, from);
      if (target === solidToastHost) {
        return path.join(import.meta.dirname, "toast-host-dom.ts");
      }
      if (target) {
        return query ? `${target}?${query}` : target;
      }
      if (specifier.startsWith(".")) {
        return undefined;
      }
      const resolved = await this.resolve(id, appEntry, { skipSelf: true });
      return resolved ?? (isInstalled(specifier) ? undefined : MISSING + specifier);
    },
    load(id) {
      return id.startsWith(MISSING) ? missingPackage(id.slice(MISSING.length)) : undefined;
    },
  };
}

export default {
  root: repoRoot,
  cacheDir: path.join(os.tmpdir(), "openclaw-ui-angular-source-tests"),
  plugins: [repoSources()],
  server: { fs: { strict: false }, watch: null },
  test: {
    environment: "jsdom",
    maxWorkers: 2,
    // It would be written outside ui-angular, and its key misses the substitutes.
    fsModuleCache: false,
    setupFiles: [path.join(import.meta.dirname, "source-tests.setup.ts")],
    include: files.map((file) => `ui/src/pages/chat/${file}.test.ts`),
  },
};
