import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { pathForMemoryTab } from "@ui/app-route-paths.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { memoryTabForRoute, type MemoryTab } from "@ui/pages/config/memory-schema.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { PluginView } from "../../../shared/plugin-host/view/plugin-view";
import { HubPageHeader, type HubPageTabs } from "../../../shared/settings-kit/hub-page-header";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { reportShellLayout } from "../../../shell/frame/page-layout";
import { ConfigPageService } from "../shell/config-page.service";
import { MemorySettings } from "./memory-settings";
import { createMemory } from "./memory-state";
import { MemoryUpgrade } from "./memory-upgrade";
import { PluginMemoryPanel } from "./plugin-memory-panel";

/** The memory of the agents, as three tabs with an address each. */
@Component({
  selector: "openclaw-memory-settings",
  imports: [
    HubPageHeader,
    InlineAlert,
    MemorySettings,
    MemoryUpgrade,
    PluginMemoryPanel,
    PluginView,
    SettingsPage,
    TranslatePipe,
  ],
  template: `
    <section class="memory-page">
      <app-hub-page-header
        page="memory"
        docsUrl="https://docs.openclaw.ai/concepts/memory"
        [active]="tab()"
        [tabs]="tabs()"
        (tabSelect)="open($event)"
      />
      <div
        id="memory-settings-panel"
        class="memory-page__panel"
        [class.memory-page__panel--settings]="tab() === 'settings'"
        role="tabpanel"
        [attr.aria-labelledby]="'memory-tab-' + tab()"
      >
        @switch (tab()) {
          @case ("settings") {
            <app-memory-settings [memory]="memory" />
          }
          @case ("memories") {
            <app-plugin-memory-panel panel="memories" [memory]="memory" />
          }
          @default {
            <div class="memory-page__overview">
              <app-memory-upgrade [upgrade]="memory.upgrade" />
              @if (showsImport()) {
                <app-settings-page>
                  <openclaw-plugin-view kind="pages" [contributionKey]="importKey" [props]="{}" />
                </app-settings-page>
              } @else if (importFailure(); as reason) {
                <app-settings-page>
                  <app-inline-alert tone="danger" [heading]="'tabs.memoryImport' | t">{{
                    reason
                  }}</app-inline-alert>
                </app-settings-page>
              }
              @if (!memory.upgrade.running()) {
                <app-plugin-memory-panel panel="overview" [memory]="memory" />
              }
            </div>
          }
        }
      </div>
    </section>
  `,
  styleUrl: "./memory-page.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemorySection {
  private readonly page = inject(ConfigPageService);
  private readonly context = inject(APPLICATION_CONTEXT);

  protected readonly memory = createMemory(this.context, {
    config: this.page.state.configObject,
    mutationDisabled: this.page.state.mutationDisabled,
  });
  protected readonly tab = computed(
    () => memoryTabForRoute(this.page.route().routeData ?? {}, this.context.basePath) ?? "overview",
  );
  protected readonly tabs = computed((): HubPageTabs<MemoryTab> => ({
    id: "memory",
    label: t("memoryPage.tablistLabel"),
    items: (["overview", "memories", "settings"] as const).map((value) => ({
      value,
      label: t(`memoryPage.tabs.${value}`),
    })),
  }));

  /** The Knowledge plugin shows the state of its import here. */
  protected readonly importKey = "knowledge/memory-import";
  private readonly plugins = storeSignal(this.context.plugins, () => this.context.plugins);
  private readonly importWanted = computed(
    () => this.memory.usesKnowledge() && this.memory.admin(),
  );
  protected readonly showsImport = computed(
    () =>
      this.importWanted() &&
      this.plugins()
        .registrations("pages")
        .some(({ key }) => key === this.importKey),
  );
  /** Says why it does not. */
  protected readonly importFailure = computed(() => {
    if (!this.importWanted()) return null;
    const failure = this.plugins().errors.find(({ pluginId }) => pluginId === "knowledge");
    return failure?.message ?? null;
  });

  constructor() {
    reportShellLayout(() => ({ memoryPage: true, toolbarHeader: true, settingsPage: true }));
  }

  protected open(tab: MemoryTab): void {
    this.context.navigate("memory", { pathname: pathForMemoryTab(tab, this.context.basePath) });
  }
}
