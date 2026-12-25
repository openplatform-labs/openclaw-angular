import { createBuilder } from "@angular-devkit/architect";
import { executeDevServerBuilder } from "@angular/build";
import { serveThemeBoot } from "./control-ui-output.mjs";
import { createDiagramScripts } from "./diagram-scripts.mjs";
import { indexHtmlTransformer } from "./index-html.mjs";
import { loadOriginalBuild } from "./original-build.mjs";
import { readPluginSettings } from "./plugin-settings.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

export default createBuilder(async function* (options, context) {
  const diagrams = createDiagramScripts();
  const { resolveControlUiBuildInfo, CONTROL_UI_THEME_BOOT } = await loadOriginalBuild();
  const { modules, serve } = await readPluginSettings();
  yield* executeDevServerBuilder(options, context, {
    buildPlugins: [repoSourcesPlugin({ diagrams, modules })],
    middleware: [diagrams.serve, serve, serveThemeBoot(CONTROL_UI_THEME_BOOT)],
    indexHtmlTransformer: indexHtmlTransformer("/", {
      diagrams,
      buildInfo: resolveControlUiBuildInfo(),
    }),
  });
});
