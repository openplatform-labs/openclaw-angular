import { lazyComponent } from "../../shared/content-views/lazy-component";

/*
 * Where the views of ./detail, ./settings and ./credentials mount.
 *
 * PluginsPage draws the components below and gives each of them the inputs
 * that are named here, so the names of classes and inputs are fixed. It shows a skeleton while
 * the code loads and a retry when that fails.
 *
 *   page  PluginsPageModel, `PluginsPageService.page`
 *   view  PluginsView, `PluginsPageService.view`
 *
 * `inject(PluginsPageService).detail` (state/plugin-detail-view.ts) has what the page of one
 * plugin needs besides its data: addresses, `ask`, skills and openSkill(), activeInstall and
 * install.*.
 *
 * Shared parts that ./detail and ./settings import instead of building them again:
 *
 *   parts/plugin-row-message.ts          <app-plugin-row-message>,
 *                                        <app-plugin-compatibility-notices>
 *   parts/plugin-card-parts.ts           <app-plugin-official-badge>, <app-plugin-author>,
 *                                        <app-plugin-state-status>, <app-plugin-state-word>
 *   parts/capability-icons.ts            CAPABILITY_FAMILY_ICONS, EXTENSION_ICONS
 *   lifecycle/plugin-install-action.ts   <app-plugin-install-action>
 *   lifecycle/plugin-lifecycle.ts        <app-plugin-lifecycle>: connect, ask, uninstall, the
 *                                        switch and the link to the settings
 *   lifecycle/plugin-ask-action.ts       <app-plugin-ask-action>
 *
 * A control that is unavailable for a reason: `[appTooltip]="reason"` with
 * `[appTooltipOptions]="{ openOnClick: true }"` (shared/floating).
 *
 * Other pages of the hub (skills, workshop, templates) can use:
 *
 *   hub/plugins-hub-header.ts            <app-plugins-hub-header>
 *   discovery/catalog-grid.ts            <app-plugin-catalog-grid>, windowed above 60 items, and
 *                                        div[appCatalogShelf]; both bring the layout of a card
 *   discovery/catalog-skeleton.ts        <app-plugin-catalog-skeleton>, div[appCatalogSkeletonCard]
 *
 * From ./detail, for the cards and the consent dialog: detail/art-tile.ts, detail/retry-error.ts.
 */

/**
 * The page of an installed plugin, on both surfaces: its overview or, with
 * `page.state.installedDetailTab === "configuration"`, its settings. It draws its own
 * <app-settings-page>. It stays mounted when `page.state.detail.pluginId` changes.
 * Inputs: page, view.
 */
export const installedDetail = lazyComponent(() =>
  import("./detail/installed-detail").then((m) => m.PluginInstalledDetail),
);

/**
 * The page of a plugin that is not installed, with its loading and failed states. It draws its own
 * <app-settings-page>. Inputs: page, view.
 */
export const catalogDetail = lazyComponent(() =>
  import("./detail/catalog-detail").then((m) => m.PluginCatalogDetail),
);

/** The tab "Advanced" of the plugin settings. Inputs: page, view. */
export const advancedSettings = lazyComponent(() =>
  import("./settings/advanced-settings").then((m) => m.PluginAdvancedSettings),
);

/** The dialogs of a skill, a tool and an MCP server. Input: preview (`page.skillPreview`). */
export const previews = lazyComponent(() =>
  import("./detail/previews").then((m) => m.PluginPreviews),
);

/** The sign-in to an MCP server, while `page.mcpLogin.dialog` has one. Input: page. */
export const accountSignIn = lazyComponent(() =>
  import("./credentials/account-sign-in").then((m) => m.PluginAccountSignIn),
);

/** The dialog that explains what enabling a plugin allows. Input: page. */
export const consentDialog = lazyComponent(() =>
  import("./consent/plugin-consent-host").then((m) => m.PluginConsentHost),
);
