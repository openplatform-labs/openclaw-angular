import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { PluginAskAction } from "../lifecycle/plugin-ask-action";
import { PluginInstallAction } from "../lifecycle/plugin-install-action";
import { PluginRowMessageView } from "../parts/plugin-row-message";
import type { PluginToolRow } from "../state/installed-plugins";
import type { PluginMcpPreview } from "../state/plugin-preview";
import { PluginsPageService } from "../state/plugins-page.service";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import { PluginArtTile } from "./art-tile";
import { PluginContentCapabilities } from "./content-capabilities";
import { PluginDetailLoading, PluginDetailLoadingCards } from "./detail-loading";
import { PluginDetailShell } from "./detail-shell";
import { PluginMetadata } from "./metadata";
import { pluginPublisher, PluginPublisher } from "./publisher";
import { PluginRecommendedPrompts } from "./recommended-prompts";
import { PluginRetryError } from "./retry-error";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The page of a plugin in the catalog that is not installed. */
@Component({
  selector: "app-plugin-catalog-detail",
  imports: [
    PluginArtTile,
    PluginAskAction,
    PluginContentCapabilities,
    PluginDetailLoading,
    PluginDetailLoadingCards,
    PluginDetailShell,
    PluginInstallAction,
    PluginMetadata,
    PluginPublisher,
    PluginRecommendedPrompts,
    PluginRetryError,
    PluginRowMessageView,
    SettingsEmpty,
    SettingsPage,
    SettingsSection,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./catalog-detail.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCatalogDetail {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();

  protected readonly detail = inject(PluginsPageService).detail;
  protected readonly reachable = { openOnClick: true };
  protected readonly state = computed(() => this.page().read(), { equal: () => false });
  private readonly entry = computed(() => this.state().catalogDetail, { equal: () => false });
  protected readonly connected = computed(() => {
    this.state();
    return this.page().gateway.connected;
  });
  protected readonly identity = computed(
    () => this.entry()?.result?.plugin ?? this.entry()?.preview ?? null,
  );
  protected readonly error = computed(() => {
    const error = this.entry()?.error;
    return error === undefined ? null : formatUiExternalText(error);
  });
  /** An older answer is not shown beside the message that reading it again failed. */
  protected readonly result = computed(() =>
    this.error() === null ? (this.entry()?.result ?? null) : null,
  );
  protected readonly publisher = computed(() => {
    const result = this.entry()?.result;
    const catalog = this.identity()?.catalog;
    return result
      ? pluginPublisher(result)
      : { handle: catalog?.author, catalogOfficial: catalog?.official };
  });
  protected readonly art = computed(() => {
    const { catalogIconUrls } = this.state();
    const own = this.identity()?.catalog.imageUrl;
    const author = this.entry()?.result?.detail.author?.imageUrl;
    const { isLoading } = this.page().icons.catalog;
    return {
      url: own && catalogIconUrls[own],
      authorUrl: author && catalogIconUrls[author],
      loading: [own, author].some((url) => Boolean(url && isLoading(url))),
    };
  });
  protected readonly installing = computed(() => {
    const progress = this.detail.install.progress();
    return progress !== undefined && progress.finishedAt === undefined;
  });
  protected readonly installable = computed(
    () => this.result()?.plugin.local.action === "install" || this.installing(),
  );
  protected readonly tools = computed((): PluginToolRow[] =>
    (this.result()?.detail.contracts?.tools ?? []).map((name) => ({
      tool: { id: name, label: name },
      name,
      access: null,
    })),
  );
  protected readonly app = computed((): PluginMcpPreview["app"] => {
    const catalog = this.identity()?.catalog;
    return catalog && { name: catalog.name, description: catalog.summary, iconUrl: this.art().url };
  });
  protected readonly prompts = computed(() => {
    this.state();
    const { recommendedPrompts } = this.page();
    return {
      busy: this.detail.install.busy() || recommendedPrompts.pending,
      blocked: recommendedPrompts.blockedReason(),
    };
  });

  protected reload(): void {
    void this.page().showCatalogDetail(this.page().state.catalogDetail?.id ?? null);
  }

  protected install(): void {
    const result = this.result();
    if (result && this.detail.install.allowed()) {
      this.detail.install.start(result);
    }
  }
}
