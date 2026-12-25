/** In place of ui/src/test-helpers/control-ui-plugin-fixture.ts, which compiles the plugins. */
import path from "node:path";
import { readPlugin } from "../../../../shared/plugin-host/testing/browser/support.mjs";

export async function prepareNativeControlUiPluginFixtures(fixtures) {
  const plugins = fixtures.map(({ pluginId }) => readPlugin(pluginId));
  return {
    assets: new Map(plugins.flatMap(({ assets }) => assets)),
    preparedBuilds: fixtures.map(({ rootDir, source }, index) => ({
      rootDir,
      source,
      declaration: { entry: path.basename(plugins[index].descriptor.entryUrl) },
    })),
    catalog: {
      revision: plugins.map(({ descriptor }) => descriptor.revision).join("-"),
      plugins: plugins.map(({ descriptor }) => descriptor),
      diagnostics: [],
      inlineViews: fixtures.flatMap(({ pluginId, inlineViews = [] }) =>
        inlineViews.map((view) => ({ ...view, pluginId })),
      ),
    },
  };
}
