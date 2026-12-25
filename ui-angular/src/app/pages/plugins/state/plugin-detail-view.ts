import { computed, effect, signal, untracked } from "@angular/core";
import { pathForPluginSettings, pathForRoute } from "@ui/app-route-paths.ts";
import type { PluginDiscoveryDetailResult, PluginInstallRequest } from "@ui/lib/plugins/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { pluginDetailLocation } from "@ui/pages/plugins/detail-tabs.ts";
import {
  dictationInstall,
  installRequestForDiscoveryDetail,
} from "@ui/pages/plugins/plugins-page-model.ts";
import { pluginRowKey } from "./plugin-row-message";
import type { PluginsPageModel } from "./plugins-page-state";
import type { PluginsView } from "./plugins-view";
import type { PluginSettingsField } from "./settings-types";

type AskAboutPlugin = (field?: PluginSettingsField) => Promise<void>;
type PluginSkill = { name: string; description?: string };

const href = ({ pathname, search }: { pathname?: string; search?: string }) =>
  `${pathname ?? ""}${search ?? ""}`;

/** What the page of one plugin needs besides its data. Call it in an injection context. */
export function createPluginDetailView(page: PluginsPageModel, view: PluginsView) {
  const { context } = page;
  const state = computed(() => page.read(), { equal: () => false });
  const listHref = computed(() => {
    state();
    return href(page.discoveryListLocation({ ...page.discovery.read() }));
  });

  const ask = signal<AskAboutPlugin | undefined>(undefined);
  effect(() => {
    const { catalogDetail, detail, result } = state();
    const { connected } = page.gateway;
    untracked(() => {
      page.help.update({ connected, result, detail, catalogDetail });
      const request = page.help.available ? page.help.ask : undefined;
      ask.set(request);
    });
  });

  /** The catalog of a plugin that is not installed, or whose files name no skills. */
  const catalogSkills = computed(() => {
    const result = state().catalogDetail?.result;
    const version = result?.plugin.catalog.latestVersion;
    return result && version && result.detail.skills.length > 0 ? { result, version } : null;
  });
  const components = computed(() => state().detail?.inspection?.components);
  const installedSkills = computed((): PluginSkill[] => {
    const known = components();
    return known?.skillDetails ?? known?.skills.map((name) => ({ name })) ?? [];
  });
  /** Installed plugins come from their files; until those are read, from the catalog. */
  const skills = computed((): PluginSkill[] => {
    if (state().detail && (installedSkills().length > 0 || components())) {
      return installedSkills();
    }
    return catalogSkills()?.result.detail.skills ?? [];
  });

  const catalogId = computed(() => state().catalogDetail?.id ?? "");
  const installKey = computed(() => `install:${catalogId()}`);
  const progress = computed(() => {
    state();
    return page.consent.read().installProgress.get(installKey());
  });

  return {
    /** The plugin list with the filters of the current address. */
    listHref,
    /** Where `view.back()` goes. */
    backHref: computed(() => {
      const { installedDetailTab } = state();
      if (installedDetailTab === "configuration") {
        return href(pluginDetailLocation(page.routeData?.location, false));
      }
      return page.surface === "discovery"
        ? listHref()
        : pathForRoute(
            new URLSearchParams(page.routeData?.location.search ?? "").get("from") === "plugins"
              ? "plugins"
              : "plugin-settings",
            context.basePath,
          );
    }),
    /** Where `view.selectDetailTab("configuration")` goes. */
    settingsHref: computed(() => {
      const { detail } = state();
      return page.surface === "discovery" && detail
        ? `${pathForPluginSettings(detail.pluginId, context.basePath)}?view=settings&from=plugins`
        : href(pluginDetailLocation(page.routeData?.location, true));
    }),
    /** Asks the assistant about the plugin, or about one setting. Undefined when it cannot. */
    ask: ask.asReadonly(),
    skills,
    openSkill(skill: PluginSkill): void {
      const { catalogDetail, detail } = page.state;
      const fromFiles = detail && installedSkills().some(({ name }) => name === skill.name);
      if (fromFiles) {
        void page.skillPreview.open(
          { source: "installed", pluginId: detail.pluginId, skillName: skill.name },
          {
            description: skill.description,
            publisher: detail.catalog?.detail.author?.handle,
          },
        );
        return;
      }
      const catalog = catalogSkills();
      if (catalog && catalogDetail) {
        const { result, version } = catalog;
        void page.skillPreview.open(
          { source: "catalog", catalogId: result.plugin.id, version, skillName: skill.name },
          {
            description: skill.description,
            publisher: result.detail.author?.handle ?? result.plugin.catalog.author,
          },
        );
      }
    },
    /** The installation of an installed plugin that is still running, for its own page. */
    activeInstall: computed(() => {
      const { detail } = state();
      return detail ? page.consent.getActiveInstall(pluginRowKey(detail.pluginId)) : undefined;
    }),
    /** The installation offered on the page of a plugin that is not installed. */
    install: {
      progress,
      busy: computed(() => Boolean(state().busy[installKey()])),
      message: computed(() => state().messages[installKey()]),
      title: view.installTitle,
      blockedReason: computed(() => page.accessBlockedReason(state().result?.mutationAllowed)),
      allowed: computed(() => {
        const { catalogDetail, messages } = state();
        return (
          page.canMutate() &&
          !view.installPaused() &&
          !messages[installKey()]?.savedInstall &&
          Boolean(catalogDetail?.result && installRequestForDiscoveryDetail(catalogDetail.result))
        );
      }),
      /** Installing a speech plugin also changes the dictation. */
      notice: computed(() => {
        const result = state().catalogDetail?.result;
        return result?.plugin.local.action === "install"
          ? (dictationInstall(result)?.notice ?? null)
          : null;
      }),
      start: (disclosed: PluginDiscoveryDetailResult) =>
        void page.installCatalogEntry(untracked(catalogId), disclosed),
      continue: (request: PluginInstallRequest) =>
        void page.consent.install(request, untracked(installKey)),
    },
    backLabel: computed(() => t("tabs.plugins")),
  };
}

export type PluginDetailView = ReturnType<typeof createPluginDetailView>;
