import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { loadPluginCatalog, loadPluginDiscoveryDetail } from "@ui/lib/plugins/index.ts";
import type {
  TemplateCatalogDetail,
  TemplateCatalogIntegration,
} from "@ui/pages/agents-home/templates-catalog-client.ts";

export type TemplatePluginPresentation = {
  name: string;
  summary?: string;
  publisher?: string;
  publisherOfficial?: boolean;
  pluginId?: string;
  imageUrl?: string;
  installed?: true;
};

/** A plugin release that the template pins. Only these have a listing to show. */
export type TemplatePluginRelease = Extract<
  TemplateCatalogIntegration,
  { kind: "plugin"; source: "clawhub" }
>;

/** By release. Null while its listing loads; absent when nothing trustworthy is known about it. */
export type TemplatePluginPresentations = ReadonlyMap<string, TemplatePluginPresentation | null>;

export function isPluginRelease(item: TemplateCatalogIntegration): item is TemplatePluginRelease {
  return item.kind === "plugin" && item.source === "clawhub";
}

export function pluginReleaseKey(ref: string, version: string): string {
  return `${ref}@${version}`;
}

/** The plugin's public listing, only when it describes exactly this package and version. */
export async function readCatalogPlugin(
  client: GatewayBrowserClient,
  ref: string,
  version: string,
): Promise<TemplatePluginPresentation | undefined> {
  const id = "ch_" + btoa(ref).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const remote = await loadPluginDiscoveryDetail(client, id, undefined, version).catch(() => null);
  const catalog = remote?.plugin?.catalog;
  if (
    !catalog?.name ||
    remote?.detail?.origin !== "clawhub" ||
    remote.detail.packageName !== ref ||
    remote.detail.remoteError ||
    remote.detail.selectedRelease?.version !== version
  ) {
    return undefined;
  }
  return {
    name: catalog.name,
    imageUrl: catalog.imageUrl,
    summary: catalog.summary,
    publisher: remote.detail.author?.handle,
    publisherOfficial: remote.detail.author?.official,
  };
}

/** Resolves the plugins of a template one by one: from the installed release, else its listing. */
export async function loadPluginPresentations(
  detail: TemplateCatalogDetail,
  scope: GatewayConnectionScope,
  host: {
    isCurrent: () => boolean;
    read: () => TemplatePluginPresentations;
    publish: (presentations: TemplatePluginPresentations) => void;
  },
): Promise<void> {
  const releases = new Map(
    detail.contents.integrations
      .filter(isPluginRelease)
      .map((item) => [pluginReleaseKey(item.ref, item.version), item] as const),
  );
  if (releases.size === 0) {
    return;
  }
  host.publish(new Map([...releases.keys()].map((key) => [key, null])));
  const result = await loadPluginCatalog(scope.client).catch(() => null);
  if (!host.isCurrent()) {
    return;
  }
  const installed = new Map(
    (result?.plugins ?? []).flatMap((plugin) =>
      plugin.installed && plugin.clawhubPackage && plugin.version
        ? [[pluginReleaseKey(plugin.clawhubPackage, plugin.version), plugin] as const]
        : [],
    ),
  );
  await Promise.all(
    [...releases].map(async ([key, item]) => {
      const local = installed.get(key);
      const presentation = local
        ? {
            name: local.name,
            summary: local.description,
            installed: true as const,
            pluginId: local.hasIcon ? local.id : undefined,
          }
        : await readCatalogPlugin(scope.client, item.ref, item.version);
      if (!host.isCurrent()) {
        return;
      }
      const next = new Map(host.read());
      if (presentation) {
        next.set(key, presentation);
      } else {
        next.delete(key);
      }
      host.publish(next);
    }),
  );
}
