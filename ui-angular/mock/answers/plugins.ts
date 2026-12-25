import type {
  PluginsCatalogBrowseResult,
  PluginsCatalogGetResult,
  PluginsListResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import { type Answers, DAY, optionalText, Refusal, text, type World } from "./kit.ts";

type Entry = PluginsCatalogGetResult["plugin"];

/** The page of one plugin in the catalog. The original mock has the lists only. */
export function pluginAnswers({ ask, now }: World): Answers {
  return {
    "plugins.catalog.get": async (params) => {
      const id = text(params, "id");
      // SAFETY: the original mock answers both methods with these types.
      const { items } = (await ask("plugins.catalog.browse")) as PluginsCatalogBrowseResult;
      const { plugins } = (await ask("plugins.list")) as PluginsListResult;
      const item = items.find((entry) => entry.id === id);
      const packageName = id.startsWith("ch_")
        ? Buffer.from(id.slice(3), "base64url").toString("utf8")
        : undefined;
      const local = plugins.find(
        (plugin) =>
          plugin.id === (item?.local.pluginId ?? id) ||
          (packageName !== undefined && plugin.packageName === packageName),
      );
      if (!item && !local) throw new Refusal(`Plugin "${id}" was not found.`);
      const entry: Entry = {
        id,
        catalog: item?.catalog ?? {
          name: local?.name ?? id,
          summary: local?.description,
          official: true,
          categories: local?.category ? [local.category] : [],
        },
        local: local
          ? {
              present: true,
              installed: local.installed,
              enabled: local.enabled,
              state: local.state,
              pluginId: local.id,
              action: "manage",
            }
          : {
              present: false,
              installed: false,
              enabled: false,
              state: "not-installed",
              ...(packageName ? { install: { source: "clawhub", packageName } } : {}),
              action: "install",
            },
      };
      const { name, summary = "", author = "openclaw", official } = entry.catalog;
      const version = local?.version ?? "1.4.0";
      return {
        plugin: entry,
        detail: {
          origin: item ? "clawhub" : "local",
          ...(packageName ? { packageName } : {}),
          requestedVersion: optionalText(params, "version"),
          selectedRelease: {
            version: optionalText(params, "version") ?? version,
            createdAt: now - 12 * DAY,
            changelog: "Reconnects faster after the network was lost.",
          },
          downloadability: { status: "downloadable" },
          metadata: { manifest: "available", readme: "available", security: "available" },
          author: { handle: author, displayName: author, official },
          topics: [...entry.catalog.categories],
          createdAt: now - 300 * DAY,
          updatedAt: now - 12 * DAY,
          readme: `# ${name}\n\n${summary}\n\n## Setup\n\n1. Install the plugin.\n2. Open its settings and sign in.\n3. Restart the gateway.\n`,
          documentationUrl: "https://docs.openclaw.ai/plugins",
          compatibility: { pluginApiRange: ">=2026.7", minGatewayVersion: "2026.7.0" },
          configuration: [
            {
              name: "enabled",
              description: "Starts the plugin with the gateway.",
              required: false,
              sensitive: false,
            },
          ],
          mcpServers: [],
          skills: [],
          versions: [
            {
              version,
              createdAt: now - 12 * DAY,
              changelog: "Reconnects faster after the network was lost.",
              tags: ["latest"],
            },
            {
              version: "1.3.0",
              createdAt: now - 60 * DAY,
              changelog: "The first version with its own settings page.",
              tags: [],
            },
          ],
          verification: { tier: official ? "official" : "community", scanStatus: "clean" },
          security: { status: "clean", verdict: "clean", checkedAt: now - 11 * DAY },
        },
      } satisfies PluginsCatalogGetResult;
    },
  };
}
