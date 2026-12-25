import { computed, DestroyRef, inject, signal } from "@angular/core";
import { asOptionalObjectRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import { pluginTabLocation } from "@ui/app-route-paths.ts";
import type { ApplicationContext, ApplicationGateway } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerMemoryWikiPanelEnglish } from "@ui/i18n/locales/en-memory-wiki-panel.ts";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { GatewayPageBinding, type GatewayPageChange } from "@ui/lib/gateway-page-binding.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { isPluginEnabledInConfigSnapshot } from "@ui/lib/plugin-activation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  canCallMemoryWikiPanelMethod,
  createMemoryWikiPanelState,
  loadMemoryWikiPanelResource,
  type MemoryWikiPanelResourceKey,
  type MemoryWikiPanelReviewPanel,
  type MemoryWikiPanelState,
  type WikiPagePreview,
} from "@ui/pages/agents/memory/wiki-resources.ts";
import type { AgentMemoryTarget } from "./agents-page-state";

registerMemoryWikiPanelEnglish();

const PREVIEW_LINES = 5000;

type TaskScope = { gateway: ApplicationGateway; epoch: number; state: MemoryWikiPanelState };

export type WikiResource<T> = {
  /** The last good value, kept while it is read again and after a failure. */
  value: T | null;
  loading: boolean;
  error: string | null;
};

export type WikiPreview = {
  /** Without content until the page was read. */
  page: WikiPagePreview;
  loading: boolean;
  error: string | null;
};

type PreviewRequest = {
  page: WikiPagePreview;
  /** Set while a read is owed, also when the connection ended it. */
  read: object | null;
  error: string | null;
};

/** The wiki of one agent. Call it in the injection context of the panel. */
export function createAgentMemory(context: ApplicationContext, target: AgentMemoryTarget) {
  const config = projectOwner(context.runtimeConfig, (source) => source.state);
  const revision = signal(0);
  const openReviewPanel = signal<MemoryWikiPanelReviewPanel | null>(null);
  const expandedCards = signal<ReadonlySet<string>>(new Set());
  const configOpening = signal<MemoryWikiPanelState | null>(null);
  const failures = new WeakMap<object, string>();
  let active = true;
  let selectedAgentId: string | null = null;
  let state = createMemoryWikiPanelState();
  let preview: PreviewRequest | null = null;
  let configLifetime = Promise.withResolvers<void>();

  const publish = () => {
    if (active) {
      revision.update((value) => value + 1);
    }
  };
  const gateway = new GatewayPageBinding(publish, {
    getGateway: () => context.gateway,
    invalidateRequests: () => {
      retireConfigOpening();
      // Running reads keep the old object, so their results are not shown.
      state = withLiveConfig({ ...state, resourceReads: {} });
    },
    onSnapshot: adoptSnapshot,
    ensureInitialData: ({ snapshot }) => {
      if (selectedAgentId && hasOperatorReadAccess(snapshot.hello?.auth ?? null)) {
        void load();
        if (preview?.read) {
          void readPreview(preview);
        }
      }
    },
  });

  function withLiveConfig(next: MemoryWikiPanelState): MemoryWikiPanelState {
    return Object.defineProperty(next, "configSnapshot", {
      configurable: true,
      enumerable: true,
      get: () => context.runtimeConfig.state.configSnapshot,
    });
  }

  function createState(snapshot = context.gateway.snapshot): MemoryWikiPanelState {
    return withLiveConfig(
      createMemoryWikiPanelState({
        client: snapshot.client,
        connected: snapshot.phase === "connected",
        hello: snapshot.hello,
        selectedAgentId,
      }),
    );
  }

  function captureScope(): TaskScope | null {
    const source = gateway.gateway;
    return source ? { gateway: source, epoch: gateway.epoch, state } : null;
  }

  function isCurrent(scope: TaskScope): boolean {
    return (
      active &&
      gateway.gateway === scope.gateway &&
      gateway.epoch === scope.epoch &&
      context.gateway === scope.gateway &&
      state === scope.state
    );
  }

  function retireConfigOpening(): void {
    configLifetime.resolve();
    configLifetime = Promise.withResolvers<void>();
  }

  function adoptSnapshot({ snapshot, initial, identityChanged }: GatewayPageChange): void {
    const connected = snapshot.phase === "connected";
    if (
      initial ||
      identityChanged ||
      (connected && !hasOperatorReadAccess(snapshot.hello?.auth ?? null))
    ) {
      state = createState(snapshot);
      if (!initial) {
        retireConfigOpening();
        preview = null;
      }
    } else {
      state.connected = connected;
      state.hello = snapshot.hello;
    }
    publish();
  }

  function selectAgent(value: string | null): void {
    const agentId = value?.trim() || null;
    if (selectedAgentId === agentId) {
      return;
    }
    selectedAgentId = agentId;
    gateway.invalidate();
    retireConfigOpening();
    preview = null;
    state = createState();
    if (agentId && state.connected) {
      void load();
    }
    publish();
  }

  async function load(key?: MemoryWikiPanelResourceKey): Promise<void> {
    const scope = captureScope();
    if (!scope?.state.selectedAgentId || !scope.state.client || !scope.state.connected) {
      return;
    }
    const { runtimeConfig } = context;
    // The config only decides for a gateway that does not list its methods.
    await (key ? runtimeConfig.refresh() : runtimeConfig.ensureLoaded()).catch(() => undefined);
    if (isCurrent(scope) && context.runtimeConfig === runtimeConfig) {
      const keys = key ? [key] : (["wikiImportInsights", "wikiOverview"] as const);
      await Promise.all(keys.map((resource) => readResource(scope, resource)));
    }
  }

  async function readResource(scope: TaskScope, key: MemoryWikiPanelResourceKey): Promise<void> {
    const settled = loadMemoryWikiPanelResource(scope.state, key);
    const read = scope.state.resourceReads[key];
    read?.promise.catch((error: unknown) => failures.set(read, formatUiError(error)));
    publish();
    await settled;
    if (isCurrent(scope)) {
      publish();
    }
  }

  function resource<T>(key: MemoryWikiPanelResourceKey, value: T | null): WikiResource<T> {
    const read = state.resourceReads[key];
    return {
      value,
      loading: read?.pending ?? false,
      error: read ? (failures.get(read) ?? null) : null,
    };
  }

  async function requestPage(scope: TaskScope, lookup: string): Promise<WikiPagePreview | null> {
    const { client, connected, selectedAgentId: agentId } = scope.state;
    if (!client || !connected || !agentId) {
      return null;
    }
    const response = await client.request("wiki.get", {
      lookup,
      fromLine: 1,
      lineCount: PREVIEW_LINES,
      agentId,
    });
    const payload = asOptionalObjectRecord(response);
    const updatedAt = normalizeOptionalString(payload?.updatedAt);
    const totalLines = payload?.totalLines;
    return {
      title: normalizeOptionalString(payload?.title) ?? lookup,
      path: normalizeOptionalString(payload?.path) ?? lookup,
      content:
        typeof payload?.content === "string" && payload.content.length > 0
          ? payload.content
          : t("memoryWikiPanel.wiki.noContent"),
      ...(typeof totalLines === "number" && Number.isFinite(totalLines)
        ? { totalLines: Math.max(0, Math.floor(totalLines)) }
        : {}),
      ...(payload?.truncated === true ? { truncated: true } : {}),
      ...(updatedAt ? { updatedAt } : {}),
    };
  }

  async function readPreview(request: PreviewRequest): Promise<void> {
    const scope = captureScope();
    if (!scope) {
      return;
    }
    const read = {};
    request.read = read;
    request.error = null;
    publish();
    const settle = (result: { page: WikiPagePreview } | { error: string }) => {
      if (preview === request && request.read === read && isCurrent(scope)) {
        Object.assign(request, result, { read: null });
        publish();
      }
    };
    try {
      const page = await requestPage(scope, request.page.path);
      settle(
        page
          ? { page }
          : { error: t("memoryWikiPanel.wiki.pageNotFound", { lookup: request.page.path }) },
      );
    } catch (error) {
      settle({ error: formatUiError(error) });
    }
  }

  const canOpenConfig = () =>
    canCallMemoryWikiPanelMethod(state, "config.openFile", "operator.admin", {
      requireAdvertisement: false,
    });

  function knowledgeAgent(): string | null {
    const plugins = asOptionalObjectRecord(
      currentConfigObject(context.runtimeConfig.state)?.plugins,
    );
    return asOptionalObjectRecord(plugins?.slots)?.memory === "knowledge"
      ? state.selectedAgentId
      : null;
  }

  const view = computed(() => {
    revision();
    config.read();
    return {
      agentId: state.selectedAgentId,
      enabled: isPluginEnabledInConfigSnapshot(
        context.runtimeConfig.state.configSnapshot,
        "memory-wiki",
        { enabledByDefault: false },
      ),
      canOpenConfig: canOpenConfig(),
      configOpening: configOpening() === state,
      /** Another plugin keeps the memory of this agent. `openKnowledge` leads there. */
      hasKnowledge: knowledgeAgent() !== null,
      imports: resource("wikiImportInsights", state.wikiImportInsights),
      overview: resource("wikiOverview", state.wikiOverview),
      preview: preview
        ? { page: preview.page, loading: preview.read !== null, error: preview.error }
        : null,
    };
  });

  const syncAgent = () => selectAgent(target.read());
  selectedAgentId = target.read()?.trim() || null;
  gateway.connect();
  const stopAgent = target.subscribe(syncAgent);
  inject(DestroyRef).onDestroy(() => {
    stopAgent();
    active = false;
    retireConfigOpening();
    preview = null;
    state = createMemoryWikiPanelState();
    gateway.dispose();
  });

  return {
    view,
    openReviewPanel: openReviewPanel.asReadonly(),
    toggleReviewPanel: (panel: MemoryWikiPanelReviewPanel) =>
      openReviewPanel.update((current) => (current === panel ? null : panel)),
    isExpanded: (panel: MemoryWikiPanelReviewPanel, pagePath: string) =>
      expandedCards().has(cardKey(panel, pagePath)),
    toggleCard: (panel: MemoryWikiPanelReviewPanel, pagePath: string) =>
      expandedCards.update((current) => {
        const key = cardKey(panel, pagePath);
        const next = new Set(current);
        if (!next.delete(key)) {
          next.add(key);
        }
        return next;
      }),
    refreshImports: () => load("wikiImportInsights"),
    refreshOverview: () => load("wikiOverview"),
    openPage(lookup: string): Promise<void> {
      if (!captureScope()?.state.connected) {
        return Promise.resolve();
      }
      preview = {
        page: { title: pathDisplayName(lookup), path: lookup, content: "" },
        read: null,
        error: null,
      };
      return readPreview(preview);
    },
    closePage(): void {
      preview = null;
      publish();
    },
    /** Opens the config file on the gateway host. */
    async openConfig(): Promise<void> {
      const scope = captureScope();
      if (!scope || !isCurrent(scope) || !canOpenConfig() || configOpening() === scope.state) {
        return;
      }
      configOpening.set(scope.state);
      try {
        await Promise.race([context.runtimeConfig.openFile(), configLifetime.promise]);
      } catch (error) {
        if (isCurrent(scope)) {
          showToast({ severity: "error", message: formatUiError(error) });
        }
      }
      if (configOpening() === scope.state) {
        configOpening.set(null);
      }
    },
    openKnowledge(query?: string): void {
      const agentId = knowledgeAgent();
      if (!agentId) {
        return;
      }
      const tab = pluginTabLocation({ pluginId: "knowledge", id: "overview" }, context.basePath);
      const search = new URLSearchParams(tab.search);
      search.set("p.agent", agentId);
      search.set("p.view", query ? "search" : "browse");
      if (query) {
        search.set("p.q", query);
      }
      context.navigate("plugin", { pathname: tab.pathname, search: `?${search.toString()}` });
    },
  };
}

export type AgentMemory = ReturnType<typeof createAgentMemory>;

const cardKey = (panel: MemoryWikiPanelReviewPanel, pagePath: string) => `${panel}:${pagePath}`;
