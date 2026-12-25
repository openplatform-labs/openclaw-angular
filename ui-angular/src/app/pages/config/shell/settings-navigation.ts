import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type { GatewayControlUiPluginTab } from "@ui/api/gateway.ts";
import {
  isSettingsNavigationRouteVisible,
  SETTINGS_SEARCHABLE_SUBPAGE_ROUTES,
  subtitleForRoute,
  titleForRoute,
  visibleSettingsNavigationGroups,
  type SettingsSearchBlock,
} from "@ui/app-navigation.ts";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { NativeDeviceSettingsCapability } from "@ui/app/native-device-settings.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  createSettingsSearchTextMatcher,
  settingsNavigationLabelForRoute,
  settingsSearchTitleRank,
} from "@ui/lib/settings-navigation.ts";

export type SettingsNavigationItem = {
  readonly routeId: RouteId;
  /** False: only some settings of the page match, not the page itself. */
  readonly showPage: boolean;
  /** Settings of the page that match the search. */
  readonly blocks: readonly SettingsSearchBlock[];
};

export type SettingsNavigationGroup = {
  readonly key: RouteId | "search-results";
  readonly labelKey: string | null;
  readonly items: readonly SettingsNavigationItem[];
  readonly plugins: readonly GatewayControlUiPluginTab[];
};

export type SettingsNavigationInput = {
  readonly query: string;
  /** Settings that match the query. Empty while the search runs. */
  readonly blocks: readonly SettingsSearchBlock[];
  readonly canAdmin: boolean;
  readonly nativeDeviceSettings: NativeDeviceSettingsCapability | null;
  readonly pluginTabs: readonly GatewayControlUiPluginTab[];
};

function withoutRepeats(blocks: readonly SettingsSearchBlock[]): SettingsSearchBlock[] {
  const seen = new Set<string>();
  return blocks.filter(({ routeId, pathname = "", search = "", hash }) => {
    const target = [routeId, pathname, search, hash].join("\0");
    return !seen.has(target) && Boolean(seen.add(target));
  });
}

/**
 * The pages of the settings navigation. With a query it lists what is named like it: pages, then
 * single settings, then the pages of a group with exactly this name. Descriptions and keywords
 * count only when no name matches.
 */
export function settingsNavigationGroups(
  input: SettingsNavigationInput,
): readonly SettingsNavigationGroup[] {
  const { canAdmin, nativeDeviceSettings, pluginTabs } = input;
  const groups = visibleSettingsNavigationGroups(canAdmin, nativeDeviceSettings);
  const query = normalizeLowercaseStringOrEmpty(input.query);
  if (!query) {
    return groups.map((group) => ({
      key: group.key,
      labelKey: group.labelKey,
      items: group.routes.map((routeId) => ({ routeId, showPage: true, blocks: [] })),
      plugins: group.labelKey === "nav.settingsGroupAgents" ? pluginTabs : [],
    }));
  }
  const visible = (routeId: RouteId) =>
    isSettingsNavigationRouteVisible(routeId, canAdmin, nativeDeviceSettings);
  const titles = (routeId: RouteId) => [
    settingsNavigationLabelForRoute(routeId, nativeDeviceSettings?.snapshot),
    titleForRoute(routeId, t),
  ];
  const matches = createSettingsSearchTextMatcher(query);
  const visibleBlocks = input.blocks.filter(({ routeId }) => visible(routeId));
  const blocks = withoutRepeats(visibleBlocks);
  const routes = [
    ...new Set([
      ...groups.flatMap((group) => group.routes),
      ...SETTINGS_SEARCHABLE_SUBPAGE_ROUTES.filter(visible),
      ...visibleBlocks.map(({ routeId }) => routeId),
    ]),
  ];
  const plugins = pluginTabs.filter((tab) => matches(tab.label));

  let pages: readonly RouteId[] = routes
    .filter((routeId) => titles(routeId).some(matches))
    .toSorted(
      (a, b) =>
        settingsSearchTitleRank(titles(a), query) - settingsSearchTitleRank(titles(b), query),
    );
  let found = blocks.filter(({ label }) => matches(label));
  if (pages.length === 0 && found.length === 0 && plugins.length === 0) {
    const inGroups = groups.flatMap(({ labelKey, routes: inGroup }) =>
      labelKey && matches(t(labelKey)) ? inGroup : [],
    );
    if (inGroups.length > 0) {
      pages = [...new Set(inGroups)];
    } else {
      pages = routes.filter((routeId) => matches(subtitleForRoute(routeId, t)));
      found = blocks;
    }
  }
  const groupPages = groups
    .flatMap(({ labelKey, routes: inGroup }) =>
      labelKey && settingsSearchTitleRank([t(labelKey)], query) === 0 ? inGroup : [],
    )
    .filter((routeId) => !pages.includes(routeId));

  const listed = new Set(
    [...pages, ...groupPages].flatMap(titles).map(normalizeLowercaseStringOrEmpty),
  );
  const blocksByRoute = Map.groupBy(
    found.filter(({ label }) => !listed.has(normalizeLowercaseStringOrEmpty(label))),
    ({ routeId }) => routeId,
  );
  const page = (routeId: RouteId): SettingsNavigationItem => ({
    routeId,
    showPage: true,
    blocks: blocksByRoute.get(routeId) ?? [],
  });
  const items = [
    ...pages.map(page),
    ...[...blocksByRoute]
      .filter(([routeId]) => !pages.includes(routeId) && !groupPages.includes(routeId))
      .map(([routeId, routeBlocks]) => ({ routeId, showPage: false, blocks: routeBlocks })),
    ...groupPages.map(page),
  ];
  return items.length > 0 || plugins.length > 0
    ? [{ key: "search-results", labelKey: null, items, plugins }]
    : [];
}
