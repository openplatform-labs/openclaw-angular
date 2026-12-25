import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { iconFor } from "../../../shared/ui/icons";
import { PluginAskAction } from "../lifecycle/plugin-ask-action";
import { PluginInstallAction } from "../lifecycle/plugin-install-action";
import { PluginLifecycle } from "../lifecycle/plugin-lifecycle";
import type { PluginMcpPreview } from "../state/plugin-preview";
import { pluginRowKey } from "../state/plugin-row-message";
import { PluginsPageService } from "../state/plugins-page.service";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import { PluginArtTile } from "./art-tile";
import { PluginCapabilityRow, PluginCapabilitySection } from "./capability-section";
import { PluginConnectionAction } from "./connection-action";
import { PluginContentCapabilities } from "./content-capabilities";
import { PluginDetailShell } from "./detail-shell";
import { PluginMetadata } from "./metadata";
import { PluginNotices } from "./plugin-notices";
import { pluginPublisher, PluginPublisher } from "./publisher";
import { PluginRecommendedPrompts } from "./recommended-prompts";
import { PluginRetryError } from "./retry-error";

registerEnglishCatalog(registerPluginManagementEnglish);

/** What an installed plugin is, contains and may do. Draw it only for a plugin in the inventory. */
@Component({
  selector: "app-plugin-installed-overview",
  imports: [
    PluginArtTile,
    PluginAskAction,
    PluginCapabilityRow,
    PluginCapabilitySection,
    PluginConnectionAction,
    PluginContentCapabilities,
    PluginDetailShell,
    PluginInstallAction,
    PluginLifecycle,
    PluginMetadata,
    PluginNotices,
    PluginPublisher,
    PluginRecommendedPrompts,
    PluginRetryError,
    TranslatePipe,
  ],
  templateUrl: "./installed-overview.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginInstalledOverview {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();
  readonly pluginId = input.required<string>();

  protected readonly detail = inject(PluginsPageService).detail;
  protected readonly icons = { account: iconFor("circleUser"), key: iconFor("key") };
  protected readonly state = computed(() => this.page().read(), { equal: () => false });
  protected readonly plugin = computed(() =>
    this.state().result?.plugins.find(({ id }) => id === this.pluginId()),
  );
  protected readonly inspection = computed(() => this.state().detail?.inspection ?? null);
  protected readonly catalog = computed(
    () => this.state().detail?.catalog ?? this.inspection()?.catalog,
  );
  protected readonly catalogLoading = computed(() => Boolean(this.state().detail?.catalogLoading));
  protected readonly publisher = computed(() =>
    pluginPublisher(this.catalog(), this.inspection()?.overview?.publisherName),
  );
  protected readonly art = computed(() => {
    const { catalogIconUrls, iconUrls } = this.state();
    const { catalog, installed } = this.page().icons;
    const own = this.catalog()?.plugin.catalog.imageUrl;
    const author = this.catalog()?.detail.author?.imageUrl;
    return {
      url: iconUrls[this.pluginId()] ?? (own && catalogIconUrls[own]),
      authorUrl: author && catalogIconUrls[author],
      loading:
        installed.isLoading(this.pluginId()) ||
        this.catalogLoading() ||
        [own, author].some((url) => Boolean(url && catalog.isLoading(url))),
    };
  });
  protected readonly lifecycle = computed(() => {
    const state = this.state();
    const page = this.page();
    return {
      pending: state.busy[pluginRowKey(this.pluginId())],
      canMutate: page.canMutate(),
      blockedReason: page.accessBlockedReason(state.result?.mutationAllowed),
    };
  });
  protected readonly prompts = computed(() => {
    const { recommendedPrompts } = this.page();
    return {
      list:
        this.plugin()?.recommendedPrompts ??
        this.inspection()?.overview?.recommendedPrompts ??
        this.catalog()?.detail.recommendedPrompts,
      busy: Boolean(this.lifecycle().pending) || recommendedPrompts.pending,
      blocked: recommendedPrompts.blockedReason(),
    };
  });
  /** The first account that is missing and that this visitor may connect. */
  protected readonly signInServer = computed(() => {
    const { busy } = this.page().mcpLogin;
    return this.view()
      .accounts()
      .find(({ connected, disabled }) => !connected && (busy || !disabled));
  });
  protected readonly credentials = computed(() =>
    (this.inspection()?.credentials ?? []).map(({ envVars, label, status }) => ({
      label,
      name: envVars.join(" / ") || label,
      ready: status === "configured",
    })),
  );
  protected readonly hasFacts = computed(() =>
    Boolean(
      this.catalog() ||
      this.plugin()?.version ||
      this.inspection()?.overview ||
      this.catalogLoading(),
    ),
  );
  protected readonly readme = computed(
    () => this.inspection()?.overview?.readme || this.catalog()?.detail.readme,
  );
  protected readonly mcpServers = computed(
    () => this.inspection()?.components?.mcpServers ?? this.catalog()?.detail.mcpServers ?? [],
  );
  /** Only one server is shown as the plugin itself, also when others are not available here. */
  protected readonly app = computed((): PluginMcpPreview["app"] => {
    const inspection = this.inspection();
    const plugin = this.plugin();
    if (
      !plugin ||
      (inspection?.declared.mcpServers.length ?? 0) > 1 ||
      inspection?.components?.unavailable.mcpServers.length
    ) {
      return undefined;
    }
    return {
      name: plugin.name,
      description: plugin.description?.trim() || this.catalog()?.plugin.catalog.summary,
      iconUrl: this.art().url,
    };
  });
  private readonly managesTools = computed(() =>
    this.view()
      .tools.rows()
      .some(({ access }) => access),
  );
  protected readonly toolRulesError = computed(() => {
    this.state();
    return this.managesTools() ? this.page().context.runtimeConfig.state.lastError : null;
  });

  protected retryToolRules(): void {
    const known = this.view()
      .tools.rows()
      .some(({ access }) => access?.allowed !== undefined);
    this.view().retryConfig(known ? "write" : "read");
  }

  protected setEnabled(enabled: boolean): void {
    const id = this.pluginId();
    void this.page().consent.mutateInstalledPlugin(
      id,
      enabled ? "enable" : "disable",
      pluginRowKey(id),
    );
  }

  protected uninstall(): void {
    void this.page().uninstall(this.pluginId(), pluginRowKey(this.pluginId()));
  }

  protected iconFailed(): void {
    this.page().icons.installed.handleError(this.pluginId());
  }
}
