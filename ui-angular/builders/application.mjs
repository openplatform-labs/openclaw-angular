import path from "node:path";
import { createBuilder } from "@angular-devkit/architect";
import { buildApplication } from "@angular/build";
import { finishDevelopmentOutput, finishGatewayOutput } from "./control-ui-output.mjs";
import { createDiagramScripts } from "./diagram-scripts.mjs";
import { indexHtmlTransformer } from "./index-html.mjs";
import { loadOriginalBuild } from "./original-build.mjs";
import { readPluginSettings } from "./plugin-settings.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

/** `mock/screens.mjs` builds the app with one page: it names a file that replaces app.pages.ts. */
const pages = process.env.OPENCLAW_UI_PAGES_FILE;

/** The mock gateway names this build, so the app sees no update and does not reload for one. */
const PICTURES_BUILD_INFO = {
  version: "2026.7.10",
  commit: "0123456789abcdef0123456789abcdef01234567",
  commitAt: "2026-07-10T11:22:33.000Z",
  builtAt: "2026-07-10T12:34:56.000Z",
  branch: null,
  dirty: false,
  release: false,
  buildId: "mock",
};

function withOnePage(options, { workspaceRoot }) {
  if (!pages) return options;
  const replacement = {
    replace: "src/app/app.pages.ts",
    with: path.relative(workspaceRoot, pages),
  };
  return { ...options, fileReplacements: [...(options.fileReplacements ?? []), replacement] };
}

/** Where Angular writes, see normalizeOptions() in @angular/build. */
function outputOf({ outputPath }, { workspaceRoot, target }) {
  const given = typeof outputPath === "string" ? { base: outputPath } : outputPath;
  const base = path.resolve(workspaceRoot, given?.base ?? path.join("dist", target.project));
  return { base, directory: path.join(base, given?.browser ?? "browser") };
}

export default createBuilder(async function* (options, context) {
  const diagrams = createDiagramScripts();
  const { resolveControlUiBuildInfo } = await loadOriginalBuild();
  const buildInfo = pages ? PICTURES_BUILD_INFO : resolveControlUiBuildInfo();
  // The names of the files then tell their content: this build is for the gateway.
  const forGateway = options.outputHashing === "all" && !options.watch;
  const output = outputOf(options, context);
  const { modules, write } = await readPluginSettings();
  const build = buildApplication(
    {
      ...withOnePage(options, context),
      ...(forGateway ? { statsJson: true } : {}),
    },
    context,
    {
      codePlugins: [repoSourcesPlugin({ diagrams, modules })],
      indexHtmlTransformer: indexHtmlTransformer(options.baseHref, {
        diagrams,
        buildInfo,
        forGateway,
      }),
    },
  );
  for await (const result of build) {
    if (result.success) write(output.directory);
    if (result.success && forGateway) {
      await finishGatewayOutput({
        ...output,
        buildInfo,
        baseHref: options.baseHref,
        keepStats: options.statsJson === true,
        log: (message) => context.logger.info(message),
        warn: (message) => context.logger.warn(message),
      });
    } else if (result.success) {
      await finishDevelopmentOutput(output);
    }
    yield result;
  }
});
