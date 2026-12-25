import { computed, DestroyRef, inject, Injectable, linkedSignal, signal } from "@angular/core";
import { isGatewayProtocolResponseError } from "@openclaw/gateway-client/browser";
import type {
  WebSearchStatusParams,
  WebSearchStatusResult,
  WebSearchTestResult,
} from "@openclaw/gateway-protocol";
import { parseModelCatalogRef } from "@openclaw/model-catalog-core/model-catalog-refs";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import { hasOperatorReadAccess, readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { ConfigFieldFailureReporter } from "@ui/lib/config/config-gateway-operations.ts";
import { configSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import {
  currentConfigObject,
  isConfigSaveFailureStatus,
} from "@ui/lib/config/config-state-model.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import { ModelCatalogReader } from "@ui/lib/model-catalog-reader.ts";
import { formatMissingOperatorReadScopeMessage } from "@ui/lib/permission-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { newSessionModelSearch } from "@ui/pages/new-session/model-location.ts";
import {
  isSearchConfigSettled,
  linkedSearchProvider,
  providerToOpen,
  readConfigValue,
  searchConfigRevision,
} from "@ui/pages/search/search-config.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
} from "../../../core/adapters/gateway-page";
import { createSettingsTargetId } from "../../../core/adapters/settings-target";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { createCredentialPresentation } from "../../plugins/state/credential-presentation";

export type SearchProvider = WebSearchStatusResult["providers"][number];
export type SearchStatus = WebSearchStatusResult & {
  /** The model of the agent, while the page has not chosen another one. */
  readonly defaultModelRef?: string;
};
export type SearchTestOutcome = WebSearchTestResult | { readonly status: "no-result" };
export type SavingSearchSetting = "enabled" | "provider";
export type ConfigPath = Array<string | number>;

export const MAX_SEARCH_QUERY_CODE_POINTS = 500;
export const SEARCH_CONFIG_PATH = ["tools", "web", "search"] as const;

function isSearchQueryTooLong(value: string): boolean {
  return (
    value.length > 2 * MAX_SEARCH_QUERY_CODE_POINTS ||
    Array.from(value).length > MAX_SEARCH_QUERY_CODE_POINTS
  );
}

function isSearchStatus(value: unknown): value is WebSearchStatusResult {
  const status = asNullableRecord(value);
  return Boolean(
    asNullableRecord(status?.["route"]) &&
    asNullableRecord(status?.["model"]) &&
    Array.isArray(status?.["providers"]),
  );
}

/** How agents search the web: the settings, the route of one agent and model, and a try of it. */
@Injectable()
export class SearchPageStore {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #runtime = this.#context.runtimeConfig;
  readonly #selection = this.#context.settingsAgentSelection;
  readonly #runtimeState = storeSignal(this.#runtime, () => this.#runtime.state);
  readonly #agents = storeSignal(this.#context.agents, () => this.#context.agents.state);
  readonly #selected = storeSignal(this.#selection, () => this.#selection.state.selectedId ?? "");
  readonly #credentials = createCredentialPresentation(this.#context.router);

  #destroyed = false;
  #agent = "";
  #configRevision = searchConfigRevision(this.#runtime.state);
  #resetModelOnConnect = false;
  #loadActive = false;

  readonly #status = signal<SearchStatus | null>(null);
  readonly #scope = signal<GatewayConnectionScope | null>(null);
  readonly #loading = signal(false);
  readonly #loadFailure = signal<{ readonly cause: unknown } | null>(null);
  readonly #models = signal<readonly ModelCatalogEntry[]>([]);
  readonly #model = signal("");
  readonly #query = signal(i18n.t("searchPage.queryDefault"));
  readonly #activeTest = signal<{ draftChanged: boolean } | null>(null);
  readonly #outcome = signal<SearchTestOutcome | "pending" | null>(null);
  readonly #selectedProvider = signal<string | null>(null);
  readonly #saving = signal<SavingSearchSetting | null>(null);
  /** The setting of a link. A choice on the page comes before it, until the next link. */
  readonly #linkedSetting = linkedSignal<string | null>(createSettingsTargetId());

  readonly #catalog: ModelCatalogReader = new ModelCatalogReader(
    () => this.#models.set(this.#catalog.snapshot.models),
    { isPresented: () => !this.#destroyed },
  );

  readonly gateway = createGatewayPage({
    gateway: () => this.#context.gateway,
    onIdentityChange: () => {
      this.#resetModelOnConnect = true;
      this.#model.set("");
      this.#selectedProvider.set(null);
    },
    invalidateRequests: () => {
      if (!this.#destroyed) this.#invalidate();
    },
    ensureInitialData: () => {
      if (this.#syncAgent() || this.#resetModelOnConnect) this.#model.set("");
      void this.load();
      this.#resetModelOnConnect = false;
    },
  });

  readonly status = this.#status.asReadonly();
  /** The connection that the shown status came from. A change made after it is gone does nothing. */
  readonly scope = this.#scope.asReadonly();
  readonly loading = this.#loading.asReadonly();
  readonly models = this.#models.asReadonly();
  /** `provider/model`, or empty for the model of the agent. */
  readonly model = this.#model.asReadonly();
  readonly query = this.#query.asReadonly();
  readonly queryTooLong = computed(() => isSearchQueryTooLong(this.#query()));
  readonly testing = computed(() => this.#activeTest() !== null);
  /** What the last test of this query on this route gave. */
  readonly outcome = this.#outcome.asReadonly();
  readonly secretFields = configSecretFields(this.#context);
  readonly runtimeState = this.#runtimeState;

  readonly loadFailure = computed(() => {
    const failure = this.#loadFailure();
    if (!failure || !this.gateway.connected()) return null;
    return failure.cause instanceof UserFacingError
      ? formatUiError(failure.cause)
      : t("searchPage.statusFailedDescription");
  });
  readonly configFailure = computed(() => {
    const state = this.#runtimeState();
    if (
      !state.lastError ||
      state.configRecoveryError ||
      (!state.configReadFailed && isConfigSaveFailureStatus(state.configAutoSaveStatus))
    ) {
      return null;
    }
    if (state.configReadFailed || !state.configFormDirty) {
      return {
        title: t("searchPage.configReadTitle"),
        description: t("searchPage.configReadDescription"),
      };
    }
    if (state.configAutoSaveStatus === "conflict") {
      return {
        title: t("configView.autoSaveConflict"),
        description: t("searchPage.configConflictDescription"),
      };
    }
    return {
      title: t("searchPage.configSaveTitle"),
      description: t("searchPage.configSaveDescription"),
    };
  });

  readonly canEdit = computed(() => {
    this.#runtimeState();
    this.gateway.snapshot();
    return (
      this.gateway.connected() &&
      readGatewayOperatorAccess(this.#context.gateway.snapshot).canAdmin &&
      this.#runtime.canPatch !== false
    );
  });
  readonly busy = computed(() => {
    const { configLoading, configSaving, configApplying } = this.#runtimeState();
    return configLoading || configSaving || configApplying;
  });
  /** The one of the two main settings that is being saved. It keeps its look and the focus. */
  readonly saving = this.#saving.asReadonly();
  readonly settingsDisabled = computed(
    () => !this.canEdit() || this.busy() || !this.#runtimeState().configSnapshot,
  );
  readonly config = computed(() => currentConfigObject(this.#runtimeState()));
  readonly #schema = computed(() => this.#runtimeState().configSchema);
  readonly schema = computed(() => {
    const { schema, unsupportedPaths } = analyzeConfigSchema(this.#schema());
    return { root: schema, unsupported: new Set(unsupportedPaths) };
  });
  readonly #search = computed(() =>
    asNullableRecord(readConfigValue(this.config(), SEARCH_CONFIG_PATH)),
  );
  readonly enabled = computed(() => {
    const value = this.#search()?.["enabled"];
    return typeof value === "boolean" ? value : (this.#status()?.enabled ?? false);
  });
  /** Empty when the gateway chooses the provider. */
  readonly configuredProvider = computed(() => {
    if (!this.config()) return this.#status()?.provider ?? "";
    const value = this.#search()?.["provider"];
    return typeof value === "string" ? value : "";
  });
  readonly providers = computed(() =>
    (this.#status()?.providers ?? []).toSorted((a, b) => a.label.localeCompare(b.label)),
  );
  /** The provider whose setup is open. */
  readonly openProvider = computed(
    () =>
      linkedSearchProvider(this.#status(), this.#linkedSetting()) ?? this.#selectedProvider() ?? "",
  );

  readonly selectedAgent = this.#selected;
  readonly agents = computed(() =>
    (this.#agents().agentsList?.agents ?? [])
      .filter((agent) => agent.kind !== "system")
      .map((agent) => ({ value: agent.id, label: agent.name || agent.id })),
  );

  readonly canTestHere = computed(() => {
    const status = this.#status();
    return Boolean(status?.testProvider || status?.route.testable);
  });
  readonly canTestInChat = computed(() => {
    const kind = this.#status()?.route.kind;
    return kind === "native" || kind === "external";
  });
  readonly testDisabled = computed(
    () =>
      !this.canEdit() ||
      !this.#query().trim() ||
      this.queryTooLong() ||
      this.testing() ||
      this.#loading() ||
      !isSearchConfigSettled(this.#runtimeState()),
  );

  constructor() {
    const stopRuntime = this.#runtime.subscribe(() => this.#syncRuntime());
    const stopSelection = this.#selection.subscribe(() => {
      if (this.#syncAgent()) void this.load();
    });
    inject(DestroyRef).onDestroy(() => {
      this.#destroyed = true;
      this.#catalog.clear();
      stopRuntime();
      stopSelection();
    });
  }

  /** The end of what may be shown of a credential, which the credential field waits for. */
  readonly presentationLifetime = (): Promise<void> => this.#credentials.lifetime;

  async load(): Promise<void> {
    const scope = this.gateway.capture();
    if (!scope || this.#loadActive) return;
    this.#invalidateTest();
    this.#loadActive = true;
    this.#loading.set(true);
    this.#loadFailure.set(null);
    const selected = this.#parameters();
    const revision = this.#configRevision;
    const current = () =>
      !this.#destroyed &&
      this.gateway.isCurrent(scope) &&
      revision === this.#configRevision &&
      JSON.stringify(this.#parameters()) === JSON.stringify(selected);
    if (this.canEdit()) {
      void this.#runtime
        .ensureLoaded()
        .then(() => this.#runtime.ensureSchemaLoaded())
        .catch(() => undefined);
    }
    this.#catalog.bind(this.#context.gateway, { agentId: selected.agentId });
    void this.#catalog.read();
    try {
      if (!hasOperatorReadAccess(this.#context.gateway.snapshot.hello?.auth ?? null)) {
        throw new UserFacingError(formatMissingOperatorReadScopeMessage("web search"));
      }
      const status = await scope.client.request("webSearch.status", selected);
      if (current()) {
        if (!isSearchStatus(status)) throw new UserFacingError(t("searchPage.statusNotReady"));
        this.#scope.update((shown) => shown ?? scope);
        this.#status.set({
          ...status,
          defaultModelRef: selected.modelId
            ? undefined
            : `${status.model.provider}/${status.model.id}`,
        });
        this.#selectedProvider.update((provider) => provider ?? providerToOpen(status));
      }
    } catch (cause) {
      if (current()) this.#loadFailure.set({ cause });
    } finally {
      this.#loadActive = false;
      if (!this.#destroyed) {
        this.#loading.set(false);
        if (!current()) void this.load();
      }
    }
  }

  /** Reads the configuration again, or saves once more what the form still holds. */
  async retryConfig(): Promise<void> {
    const scope = this.gateway.capture();
    if (!scope) return;
    const runtime = this.#runtime;
    if (runtime.state.configFormDirty && !runtime.state.configReadFailed) {
      await runtime.retry();
      return;
    }
    await runtime.refresh();
    if (this.gateway.isCurrent(scope)) await runtime.refreshSchema();
  }

  setEnabled(enabled: boolean): void {
    void this.#save("enabled", enabled);
  }

  /** Also opens the setup of a provider that is chosen by name. */
  chooseProvider(provider: string): void {
    if (provider) this.#openSetup(provider);
    void this.#save("provider", provider || undefined);
  }

  /** Whether agents search with this provider, or would if it were set up. */
  inUse(provider: string): boolean {
    return provider === this.configuredProvider() || provider === this.#status()?.route.provider;
  }

  toggleProvider(provider: string): void {
    this.#openSetup(provider === this.openProvider() ? "" : provider);
  }

  selectAgent(agent: string): void {
    this.#selection.set(agent);
  }

  selectModel(model: string): void {
    this.#model.set(model);
    void this.load();
  }

  /**
   * Saves one value of the connection that the field was drawn for. `undefined` takes the value out
   * of the configuration.
   */
  async patch(
    scope: GatewayConnectionScope | null,
    path: ConfigPath,
    value: unknown,
    reportFailure?: ConfigFieldFailureReporter,
  ): Promise<boolean> {
    if (!scope || !this.gateway.isCurrent(scope) || !this.canEdit() || this.busy()) return false;
    this.#invalidateTest();
    if (value === undefined) this.#runtime.removeFormValue(path);
    else this.#runtime.patchForm(path, value);
    const saved = await this.#runtime.flushFormChanges(reportFailure);
    if (saved && this.gateway.isCurrent(scope)) await this.load();
    return saved;
  }

  discard(path: ConfigPath, reportFailure: ConfigFieldFailureReporter): Promise<boolean> {
    return this.#runtime.discardFormValue(path, reportFailure);
  }

  setQuery(query: string): void {
    this.#query.set(query);
    const test = this.#activeTest();
    if (test) test.draftChanged = true;
    this.#outcome.set(null);
  }

  async test(): Promise<void> {
    const scope = this.#scope();
    const status = this.#status();
    if (!scope || !this.gateway.isCurrent(scope) || !this.canTestHere() || this.testDisabled()) {
      return;
    }
    const selected = this.#parameters();
    const test = { draftChanged: false };
    /** Nobody waits for this answer any more once the route or the query is another one. */
    const current = () =>
      this.#activeTest() === test &&
      !test.draftChanged &&
      !this.#destroyed &&
      this.gateway.isCurrent(scope) &&
      JSON.stringify(this.#parameters()) === JSON.stringify(selected);
    this.#activeTest.set(test);
    this.#outcome.set("pending");
    try {
      const response = await scope.client.request<WebSearchTestResult>("webSearch.test", {
        ...selected,
        ...(status?.testProvider ? { providerId: status.testProvider.id } : {}),
        query: this.#query().trim(),
      });
      if (current()) {
        if (response.status === "error") {
          showToast({
            severity: "error",
            message: response.error || t("searchPage.testProviderFailed"),
          });
        }
        this.#outcome.set(response);
      }
    } catch (cause) {
      if (current()) {
        const fallback = t("searchPage.testRequestFailed");
        showToast({
          severity: "error",
          message: isGatewayProtocolResponseError(cause)
            ? formatUiError(cause, fallback)
            : fallback,
        });
        this.#outcome.set({ status: "no-result" });
      }
    } finally {
      this.#activeTest.update((active) => (active === test ? null : active));
    }
  }

  openChat(): void {
    const scope = this.#scope();
    const status = this.#status();
    if (!scope || !status || !this.gateway.isCurrent(scope) || this.#loading()) return;
    this.#context.navigate("new-session", {
      search: newSessionModelSearch(status.agentId, `${status.model.provider}/${status.model.id}`),
    });
  }

  openPlugins(): void {
    this.#context.navigate("plugins");
  }

  /** Everything a provider can be set to, on the page of its plugin. */
  pluginLocation(pluginId: string): { readonly pathname: string; readonly search: string } {
    const root = pathForRoute("plugin-settings", this.#context.basePath);
    return { pathname: `${root}/${encodeURIComponent(pluginId)}`, search: "?view=settings" };
  }

  openPlugin(pluginId: string): void {
    this.#context.navigate("plugin-settings", this.pluginLocation(pluginId));
  }

  async #save(key: SavingSearchSetting, value: unknown): Promise<void> {
    this.#saving.set(key);
    try {
      await this.patch(this.#scope(), [...SEARCH_CONFIG_PATH, key], value);
    } finally {
      this.#saving.set(null);
    }
  }

  #parameters(): WebSearchStatusParams {
    const model = parseModelCatalogRef(this.#model());
    return {
      ...(this.#agent ? { agentId: this.#agent } : {}),
      ...(model ? { modelProvider: model.provider, modelId: model.modelId } : {}),
    };
  }

  #openSetup(provider: string): void {
    if (provider !== this.openProvider()) this.#credentials.retire();
    this.#linkedSetting.set(null);
    this.#selectedProvider.set(provider);
  }

  #syncRuntime(): void {
    const { state } = this.#runtime;
    if (!isSearchConfigSettled(state)) this.#invalidateTest();
    const revision = searchConfigRevision(state);
    if (revision !== this.#configRevision) {
      this.#configRevision = revision;
      void this.load();
    }
  }

  #syncAgent(): boolean {
    const agent = this.#selection.state.selectedId ?? "";
    if (agent === this.#agent) return false;
    this.#agent = agent;
    this.#model.set("");
    this.#invalidate();
    return true;
  }

  #invalidateTest(): void {
    this.#activeTest.set(null);
    this.#outcome.set(null);
  }

  #invalidate(): void {
    this.#credentials.retire();
    this.#invalidateTest();
    this.#scope.set(null);
    this.#status.set(null);
    this.#catalog.clear();
    this.#models.set([]);
  }
}
