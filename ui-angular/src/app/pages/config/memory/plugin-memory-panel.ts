import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { ControlUiSettingsSnapshot } from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import { pathForMemoryTab } from "@ui/app-route-paths.ts";
import { i18n } from "@ui/i18n/index.ts";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import {
  memoryTabForRoute,
  resolveMemoryEngineSelection,
  selectedEngineId,
} from "@ui/pages/config/memory-schema.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import {
  type PluginSettingsSource,
  PluginSettingsView,
} from "../../../shared/plugin-host/settings";
import { ConfigPageService } from "../shell/config-page.service";
import { memoryPlugin, memoryPluginState } from "./memory-catalog";
import type { MemoryState } from "./memory-state";

/** A tab that the plugin of the memory engine draws. It follows the agent of the settings. */
@Component({
  selector: "app-plugin-memory-panel",
  imports: [PluginSettingsView],
  template: `<app-plugin-settings-view [source]="source()" />`,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginMemoryPanel {
  readonly panel = input.required<"overview" | "memories">();
  readonly memory = input.required<MemoryState>();

  private readonly application = inject(APPLICATION_CONTEXT);
  private readonly page = inject(ConfigPageService);
  private readonly listeners = new Set<() => void>();

  protected readonly source = computed((): PluginSettingsSource => {
    const { application } = this;
    const panel = this.panel();
    return {
      placement: { section: "memory", panel },
      readSnapshot: () => this.readSnapshot(panel),
      subscribe: (listener) => this.subscribe(listener),
      navigate: (tab) =>
        application.navigate("memory", {
          // Dreams used to be a tab of its own.
          pathname: pathForMemoryTab(tab === "dreams" ? "overview" : tab, application.basePath),
        }),
      refreshAgents: () => void application.agents.ensureList(),
    };
  });

  constructor() {
    effect(() => {
      this.page.route();
      this.memory().catalog();
      untracked(() => this.listeners.forEach((listener) => listener()));
    });
  }

  private subscribe(listener: () => void): () => void {
    const { agents, gateway, runtimeConfig, settingsAgentSelection } = this.application;
    this.listeners.add(listener);
    const stops = [settingsAgentSelection, gateway, runtimeConfig, agents, i18n].map((source) =>
      source.subscribe(listener),
    );
    return () => {
      this.listeners.delete(listener);
      stops.forEach((stop) => stop());
    };
  }

  private readSnapshot(panel: "overview" | "memories"): ControlUiSettingsSnapshot | null {
    const { agents, basePath, gateway, runtimeConfig, settingsAgentSelection } = this.application;
    const { routeData } = this.page.route();
    if (!routeData || memoryTabForRoute(routeData, basePath) !== panel) return null;
    const selection = resolveMemoryEngineSelection(currentConfigObject(runtimeConfig.state) ?? {});
    const id = selectedEngineId(selection);
    const catalog = this.memory().catalog();
    const plugin = memoryPlugin(catalog, id);
    const isEngine = (candidate = plugin) =>
      Boolean(candidate?.installed && candidate.kind?.includes("memory"));
    const name = isEngine() ? plugin?.name.trim() : undefined;
    const ambiguous =
      catalog.kind === "ready" &&
      catalog.plugins.some(
        (other) => other.id !== id && isEngine(other) && other.name.trim() === name,
      );
    let availability: ControlUiSettingsSnapshot["engine"]["availability"] = "unknown";
    if (id !== null) {
      availability =
        catalog.kind === "ready" && !plugin?.installed ? "missing" : memoryPluginState(catalog, id);
    }
    return {
      agentId: settingsAgentSelection.state.selectedId,
      agentsLoading: agents.state.agentsLoading,
      agentsError: agents.state.agentsError,
      engine: {
        kind: selection.kind,
        id,
        ...(name && { label: ambiguous && name !== id ? `${name} (${id})` : name }),
        availability,
      },
      connected: gateway.snapshot.phase === "connected",
      advertisedMethods: gateway.snapshot.hello?.features?.methods,
      connectionEpoch: this.memory().connectionEpoch(),
      routeIntent: JSON.stringify([routeData.pathname, routeData.search, routeData.hash]),
      locale: getLocale(),
    };
  }
}
