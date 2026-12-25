import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
} from "@angular/core";
import { registerPluginConsentEnglish } from "@ui/i18n/locales/en-plugin-consent.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { PLUGINS_HUB_PANEL_ID, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { ChatImportBoundary } from "../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { LoadingState } from "../../shared/ui/loading-state";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { PluginRetryError } from "./detail/retry-error";
import { PluginCatalogFilterMenu } from "./discovery/catalog-filter-menu";
import { PluginCatalogResultsView } from "./discovery/catalog-results";
import { CatalogReturn } from "./hub/catalog-return";
import { PluginsHubHeader } from "./hub/plugins-hub-header";
import { RemovalHeading } from "./hub/removal-heading.directive";
import { PluginSettingsInventory } from "./inventory/settings-inventory";
import { PluginRowMessageView } from "./parts/plugin-row-message";
import {
  accountSignIn,
  catalogDetail,
  consentDialog,
  installedDetail,
  previews,
} from "./plugins-mounts";
import { PluginsPageService } from "./state/plugins-page.service";

registerEnglishCatalog(registerPluginManagementEnglish);
registerEnglishCatalog(registerPluginConsentEnglish);

/** The plugin hub (route `plugins`) and the settings of plugins (route `plugin-settings`). */
@Component({
  selector: "openclaw-plugins-page",
  imports: [
    ChatImportBoundary,
    IconButton,
    LoadingState,
    PluginCatalogFilterMenu,
    PluginCatalogResultsView,
    PluginRetryError,
    PluginRowMessageView,
    PluginSettingsInventory,
    PluginsHubHeader,
    RemovalHeading,
    SettingsPage,
    SettingsPageHeader,
    SettingsSkeleton,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [PluginsPageService],
  templateUrl: "./plugins.page.html",
  styles: `
    :host {
      display: contents;
    }

    .plugins-loading {
      color: var(--muted);
    }

    /* As wide as the column below it. */
    .notice {
      box-sizing: border-box;
      max-width: 760px;
      margin-inline: auto;
      padding-inline: var(--space-4);

      &.wide {
        max-width: 1120px;
      }
    }

    @media (max-width: 640px) {
      .notice {
        padding-inline: 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginsPage {
  readonly routeId = input.required<string>();

  protected readonly service = inject(PluginsPageService);
  protected readonly page = this.service.page;
  protected readonly view = this.service.view;
  protected readonly icons = { settings: iconFor("settings") };
  protected readonly lazy = {
    accountSignIn,
    catalogDetail,
    consentDialog,
    installedDetail,
    previews,
  };

  private readonly place = new CatalogReturn(this.page);
  private readonly panel = viewChild<ElementRef<HTMLElement>>("panel");
  private readonly catalog = viewChild(PluginCatalogResultsView);

  /** Which part fills the page. */
  protected readonly content = computed(() => {
    const { catalogDetail: entry, detail } = this.page.read();
    if (this.page.surface === "settings") {
      return detail?.pluginId ? "installed-detail" : "inventory";
    }
    if (!entry) {
      return "catalog";
    }
    // While it installs, the plugin keeps the page with the progress.
    return detail?.pluginId && !this.page.consent.getActiveInstall(`install:${entry.id}`)
      ? "installed-detail"
      : "catalog-detail";
  });
  protected readonly surface = computed(() => this.page.surface);
  protected readonly hubPanel = computed(() => ({
    id: PLUGINS_HUB_PANEL_ID,
    labelledBy: this.service.hubTabs().length > 0 ? "plugins-tab-plugins" : null,
  }));
  /** The list of installed plugins is still on its way, and a plugin of the catalog waits for it. */
  protected readonly loadingInventory = computed(() => {
    const { catalogDetail: entry, result } = this.page.read();
    return entry && this.page.loading && !result ? { named: entry.result !== null } : null;
  });
  protected readonly pageNotice = computed(() => this.page.read().pageNotice ?? undefined);
  protected readonly views = { page: this.page, view: this.view };
  protected readonly previewInputs = { preview: this.page.skillPreview };
  protected readonly pageInput = { page: this.page };
  /** The dialogs load when the first of their kind opens, and stay to close by themselves. */
  protected readonly wantsPreviews = onceTrue(() => {
    const { capability, skill } = this.page.skillPreview.read();
    return Boolean(capability ?? skill);
  });
  protected readonly wantsSignIn = onceTrue(
    () => this.page.mcpLogin.dialog.state().phase !== "idle",
  );
  protected readonly wantsConsent = onceTrue(() => Boolean(this.page.consent.read().consent));

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.page.refreshCatalog(),
    });
    afterRenderEffect((onCleanup) => {
      const panel = this.panel()?.nativeElement;
      if (this.catalog() && panel) {
        onCleanup(untracked(() => this.place.restore(panel)));
      }
    });
  }

  protected selectTab(tab: PluginsHubTab): void {
    if (tab !== "plugins") {
      this.page.context.navigate(tab);
    }
  }

  protected openEntry(id: string): void {
    const panel = this.panel()?.nativeElement;
    if (panel) {
      this.place.remember(panel);
    }
    this.view.openEntry(id);
  }
}

function onceTrue(source: () => boolean) {
  return linkedSignal<boolean, boolean>({
    source,
    computation: (value, previous) => value || previous?.value === true,
  }).asReadonly();
}
