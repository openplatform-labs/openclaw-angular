import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import type { GatewayControlUiPluginTab } from "@ui/api/gateway.ts";
import { navigationIconForRoute, type SettingsSearchBlock } from "@ui/app-navigation.ts";
import {
  pathForRoute,
  pluginTabKey,
  pluginTabLocation,
  type RouteId,
} from "@ui/app-route-paths.ts";
import type { ApplicationContext, ApplicationNavigationOptions } from "@ui/app/context-types.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { currentThemeBranding, subscribeThemeBranding } from "@ui/app/theme-branding.ts";
import { isIconName, type IconName } from "@ui/components/icon-data.ts";
import { i18n } from "@ui/i18n/index.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSettingsSidebarEnglish } from "@ui/i18n/locales/en-settings-sidebar.ts";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import { i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import {
  settingsNavigationLabelForRoute,
  settingsNavigationOwnerRoute,
} from "@ui/lib/settings-navigation.ts";
import { createSettledRead } from "../../agents/state/settled-read";
import { settingsNavigationGroups } from "./settings-navigation";

registerEnglishCatalog(registerRouteSubtitlesEnglish);
registerEnglishCatalog(registerSettingsSidebarEnglish);

export type SettingsSidebarInput = {
  readonly activeRouteId: RouteId;
  /** Base path included. */
  readonly location: RouteLocation;
  readonly canAdmin: boolean;
  readonly pluginTabs: readonly GatewayControlUiPluginTab[];
  readonly activePluginTab: GatewayControlUiPluginTab | null;
  /** Kept by the shell, so that it survives leaving the settings. */
  readonly query: string;
};

export type SettingsSidebarLink = {
  readonly key: string;
  readonly kind: "page" | "setting" | "plugin";
  readonly routeId: RouteId;
  readonly href: string;
  readonly label: string;
  /** Page of a setting, unless both have the same name. */
  readonly page: string | null;
  /** Null: the mark of the current brand. */
  readonly icon: IconName | null;
  readonly current: "page" | "location" | null;
  /** For a plain click. Leave clicks with a modifier key to the browser. */
  readonly open: () => void;
};

export type SettingsSidebarGroup = {
  readonly key: string;
  readonly label: string | null;
  readonly links: readonly SettingsSidebarLink[];
};

export type SettingsSearchStatus =
  /** Nothing to say: no search, or it found something. */
  | { readonly kind: "idle" }
  | { readonly kind: "loading" | "empty"; readonly message: string }
  | { readonly kind: "error"; readonly message: string; readonly retry: () => void };

type FindBlocks = typeof import("@ui/pages/config/settings-search.ts").findSettingsSearchBlocks;
type SearchParams = Parameters<FindBlocks>[0];

/**
 * Navigation and search of the settings. The search covers the pages at once, and single settings
 * once their index, the configuration and its schema are loaded. Needs an injection context.
 */
export function createSettingsSidebar(
  context: ApplicationContext,
  input: Signal<SettingsSidebarInput>,
  actions: {
    navigate: (routeId: RouteId, options?: ApplicationNavigationOptions) => void;
    /** Must change `input().query`. */
    setQuery: (query: string) => void;
  },
) {
  const { basePath, nativeDeviceSettings = null } = context;
  const gateway = projectOwner(context.gateway, (owner) => owner.snapshot);
  const config = projectOwner(context.config, (owner) => owner.current);
  const runtimeConfig = projectOwner(context.runtimeConfig, (owner) => owner);
  const branding = projectSource(null, {
    read: currentThemeBranding,
    subscribe: (_source, notify) => subscribeThemeBranding(notify),
    equality: Object.is,
  });

  const query = computed(() => input().query);
  const searching = computed(() => query().trim() !== "");
  const canAdmin = computed(() => input().canAdmin);
  const schemaRead = createSettledRead(() => runtimeConfig.read().schemaRead);
  const schema = computed(() =>
    schemaRead().value?.ok ? runtimeConfig.read().state.configSchema : null,
  );
  const schemaStatus = computed((): "loading" | "error" | "ready" => {
    const { phase, hello } = gateway.read();
    // Without read access there is no schema to wait for.
    if (phase === "connected" && !hasOperatorReadAccess(hello?.auth ?? null)) {
      return "ready";
    }
    const { value, error } = schemaRead();
    if (error !== undefined || value?.ok === false) {
      return "error";
    }
    return schema() === null ? "loading" : "ready";
  });
  const params = computed((): SearchParams => {
    const { selfUser, hello } = gateway.read();
    const { state } = runtimeConfig.read();
    return {
      query: query(),
      openclawIdEnabled: config.read().openclawIdEnabled,
      schema: schema(),
      value: currentConfigObject(state),
      uiHints: state.configUiHints,
      identityAvailable: Boolean(selfUser),
      multipleProfiles: hello?.policy?.hasMultipleSessionSharingIdentities === true,
      basePath,
      canAdmin: canAdmin(),
      nativeDeviceSettings,
    };
  });

  type Outcome = {
    params: SearchParams;
    locale: unknown;
    blocks: readonly SettingsSearchBlock[];
    failed: boolean;
  };
  const outcome = signal<Outcome | null>(null);
  const attempt = signal(0);
  effect((onCleanup) => {
    attempt();
    const request = { params: params(), locale: i18nRevision() };
    if (!request.params.query.trim()) {
      return;
    }
    let active = true;
    onCleanup(() => (active = false));
    const settle = (blocks: readonly SettingsSearchBlock[], failed: boolean) => {
      if (active) {
        outcome.set({ ...request, blocks, failed });
      }
    };
    const find = async () => {
      const { findSettingsSearchBlocks } = await import("@ui/pages/config/settings-search.ts");
      // The index brings its own texts.
      await i18n.prepareLocale();
      return active ? findSettingsSearchBlocks(request.params) : [];
    };
    find().then(
      (blocks) => settle(blocks, false),
      () => settle([], true),
    );
  });
  /** Blocks of an earlier query, schema or language do not count: their links may be wrong. */
  const currentOutcome = computed(() => {
    const settled = outcome();
    return settled?.params === params() && settled.locale === i18nRevision() ? settled : null;
  });

  const pageLabel = (routeId: RouteId) =>
    settingsNavigationLabelForRoute(routeId, nativeDeviceSettings?.snapshot);

  function pageLink(routeId: RouteId): SettingsSidebarLink {
    return {
      key: routeId,
      kind: "page",
      routeId,
      href: pathForRoute(routeId, basePath),
      label: pageLabel(routeId),
      page: null,
      icon: routeId === "custodian" ? null : navigationIconForRoute(routeId),
      current: settingsNavigationOwnerRoute(input().activeRouteId) === routeId ? "page" : null,
      open: () => actions.navigate(routeId),
    };
  }

  function settingLink(block: SettingsSearchBlock): SettingsSidebarLink {
    const { routeId, pathname, search, hash, label } = block;
    const { activeRouteId, location } = input();
    const href = `${pathname ?? pathForRoute(routeId, basePath)}${search ?? ""}${hash}`;
    const page = pageLabel(routeId);
    return {
      key: href,
      kind: "setting",
      routeId,
      href,
      label,
      page: page === label ? null : page,
      icon: navigationIconForRoute(routeId),
      current:
        activeRouteId === routeId &&
        location.hash === hash &&
        (pathname === undefined || location.pathname === pathname) &&
        (search === undefined || location.search === search)
          ? "location"
          : null,
      open: () =>
        actions.navigate(routeId, {
          ...(pathname ? { pathname } : {}),
          ...(search ? { search } : {}),
          hash,
        }),
    };
  }

  function pluginLink(tab: GatewayControlUiPluginTab): SettingsSidebarLink {
    const location = pluginTabLocation(tab, basePath);
    const active = input().activePluginTab;
    return {
      key: pluginTabKey(tab),
      kind: "plugin",
      routeId: "plugin",
      href: `${location.pathname}${location.search}`,
      label: tab.label,
      page: null,
      icon: isIconName(tab.icon) ? tab.icon : navigationIconForRoute("plugin"),
      current: active?.pluginId === tab.pluginId && active.id === tab.id ? "page" : null,
      open: () => actions.navigate("plugin", location),
    };
  }

  const groups = computed((): readonly SettingsSidebarGroup[] => {
    // Titles name the brand and follow the language.
    branding.read();
    i18nRevision();
    return settingsNavigationGroups({
      query: query(),
      blocks: currentOutcome()?.blocks ?? [],
      canAdmin: canAdmin(),
      nativeDeviceSettings,
      pluginTabs: input().pluginTabs,
    }).map((group) => ({
      key: group.key,
      label: group.labelKey && t(group.labelKey),
      links: [
        ...group.items.flatMap(({ routeId, showPage, blocks }) => [
          ...(showPage ? [pageLink(routeId)] : []),
          ...blocks.map(settingLink),
        ]),
        ...group.plugins.map(pluginLink),
      ],
    }));
  });

  const searchStatus = computed((): SettingsSearchStatus => {
    if (!searching()) {
      return { kind: "idle" };
    }
    const settled = currentOutcome();
    if (settled?.failed || schemaStatus() === "error") {
      return { kind: "error", message: t("nav.settingsLoadFailed"), retry: retrySearch };
    }
    if (!settled || schemaStatus() === "loading") {
      return { kind: "loading", message: t("common.loading") };
    }
    return groups().length === 0
      ? { kind: "empty", message: t("nav.settingsSearchNoResults") }
      : { kind: "idle" };
  });

  function retrySearch(): void {
    if (untracked(schemaStatus) === "error") {
      context.runtimeConfig.refreshSchema().catch(() => undefined);
    }
    attempt.update((value) => value + 1);
  }

  return {
    groups,
    query,
    searching,
    searchStatus,
    /** Loads what the search needs as soon as there is a query. */
    search(next: string): void {
      actions.setQuery(next);
      if (next.trim()) {
        // A failure shows as the state of the search.
        context.runtimeConfig.ensureLoaded().catch(() => undefined);
        context.runtimeConfig.ensureSchemaLoaded().catch(() => undefined);
      }
    },
  };
}

export type SettingsSidebarState = ReturnType<typeof createSettingsSidebar>;
