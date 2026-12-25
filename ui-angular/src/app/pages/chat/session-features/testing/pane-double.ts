import { computed, signal, type Signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { AgentsListResult, GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { PresencePayload } from "@ui/app/user-profile.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { SidebarLayout } from "@ui/pages/chat/sidebar-layout.ts";
import { onTestFinished, vi } from "vitest";
import type { ChatPaneConnectionScope, PaneCore } from "../../../../chat/contracts/pane-core";
import type { PanePanels, PanePanelToggles } from "../../../../chat/contracts/pane-panels";
import {
  createLiveChat,
  SESSION_KEY,
  type LiveHandlers,
} from "../../live-events/testing/live-chat-fixture";
import {
  createPaneSessionFeatures,
  type ChatSessionFeatures,
} from "../create-pane-session-features";
import { createPanePlacement } from "../session-placement";

type Deferred = Parameters<ApplicationContext["gateway"]["defer"]>[0];

/** Test support only. */
export type PaneDoubleInit = {
  handlers?: LiveHandlers;
  rows?: GatewaySessionRow[];
  methods?: string[];
  snapshot?: Partial<ApplicationGatewaySnapshot>;
  host?: Partial<ChatPageHost>;
  sessionKey?: string;
  presence?: PresencePayload;
  context?: Record<string, unknown>;
};

const TRACKED = [
  "agentsList",
  "assistantAgentId",
  "chatModelCatalog",
  "chatModelCatalogError",
  "chatModelsLoading",
  "chatQueue",
  "chatSending",
  "client",
  "connected",
  "connectionEpoch",
  "currentSessionId",
  "hello",
  "modelAuthStatusResult",
  "sessionKey",
  "sessionsLoading",
  "sessionsResult",
  "sessionsResultAgentId",
  "settings",
] as const satisfies readonly (keyof ChatPageHost)[];

/** The page state of the pane makes these fields readable in a computed. */
function trackField<K extends keyof ChatPageHost>(host: ChatPageHost, key: K): void {
  const value = signal(host[key]);
  Object.defineProperty(host, key, {
    configurable: true,
    enumerable: true,
    get: () => value(),
    set: (next: ChatPageHost[K]) => value.set(next),
  });
}

const store = <T extends object>(value: T) => {
  const listeners = new Set<() => void>();
  return Object.assign(value, {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: () => listeners.forEach((listener) => listener()),
  });
};

export const SELF = {
  id: "self",
  name: "Self",
  identity: { type: "profile", id: "self" },
} as const;

/** The people who look at the session besides the user. */
export const presenceOf = (others: string[], sessionKey = SESSION_KEY): PresencePayload => ({
  presence: [SELF.id, ...others].map((id) => ({
    instanceId: `instance-${id}`,
    user: { id, name: id, identity: { type: "profile", id } },
    watchedSessions: [sessionKey],
    ts: 1,
  })),
});

/**
 * The session features on a PaneCore and PanePanels that only keep values. The gateway, the live
 * events, the run engine and the sessions list are the scripted ones of createLiveChat.
 */
export function createPaneDouble(init: PaneDoubleInit = {}) {
  const agentsList: AgentsListResult = {
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [{ id: "main", kind: "agent", workspace: "/work/main" }],
  };
  const agents = store({ state: { agentsList }, ensureList: vi.fn(async () => agentsList) });
  const navigation = store({
    snapshot: { sidebarEntries: [] as string[] },
    update: (patch: { sidebarEntries?: string[] }) => {
      navigation.snapshot = { ...navigation.snapshot, ...patch };
      navigation.publish();
    },
  });
  const config = store({ current: { chatBubblesEnabled: false } });
  const runtimeConfig = store({ state: { connected: true }, canPatch: true });
  const placementStartup = store({ get: vi.fn(() => null), pause: vi.fn() });
  const navigate = vi.fn();
  const inputs = {
    paneId: signal("pane"),
    compact: signal(false),
    onboarding: signal(false),
    subagentReader: signal<{ onBack: () => void } | undefined>(undefined),
    viewport: signal<{ narrow?: boolean; mergedChrome?: boolean } | undefined>(undefined),
    routeResolutionPending: signal(false),
    sessionKey: signal(""),
    onPaneSessionChange: signal(vi.fn(() => true)),
  };
  const presented = signal(true);
  const active = signal(true);
  const alive = { value: true };
  const generation = signal(1);
  const connectedClient = signal<GatewayBrowserClient | null>(null);
  const presence = signal<PresencePayload | undefined>(init.presence);
  const cachedSessionState = signal<ChatSessionStateSnapshot | undefined>(undefined);
  const cachedPending = signal(false);
  /** Changes that wait for the connection. Like the gateway, it takes none while connected. */
  const deferred: Deferred[] = [];
  const defer = vi.fn((intent: Deferred) => {
    if (context.gateway.snapshot.phase === "connected") {
      return false;
    }
    deferred.push(intent);
    return true;
  });
  const errors: { message: string; expected: boolean }[] = [];
  const mutation = { current: new AbortController() };
  const draft = { current: new AbortController() };
  const layout = signal<SidebarLayout>({ columns: [] });
  const panelHosts = new Set<string>();
  const deliverPanelEvent = vi.fn(() => true);
  const mobile = signal(false);
  const childRoster = signal<PanePanels["childRoster"] extends Signal<infer T> ? T : never>({
    subagentSessions: [],
    subagentSessionsHydrated: true,
    subagentSessionsPending: false,
    subagentSessionsUnavailable: false,
    subagentParentKey: undefined,
  });
  let toggles: PanePanelToggles | undefined;
  let features: ChatSessionFeatures | undefined;
  let core!: PaneCore;
  let context!: ApplicationContext;

  const hook =
    <Name extends keyof ChatSessionFeatures["hooks"]>(name: Name) =>
    (...args: Parameters<ChatSessionFeatures["hooks"][Name]>) => {
      if (name === "onConnected") {
        connectedClient.set(context.gateway.snapshot.client);
      } else if (name === "onConnectionChanged") {
        generation.update((value) => value + 1);
        connectedClient.set(null);
      }
      // SAFETY: the arguments are those of the same hook.
      (features?.hooks[name] as ((...values: unknown[]) => void) | undefined)?.(...args);
    };

  const hosted = (slot: string) =>
    layout().columns.some((column) => column.panels.some((panel) => panel.slot === slot));
  const members = {
    layout,
    savedLayout: layout,
    definitions: signal([]),
    rails: computed(() => ({
      openPanelSlot: vi.fn(),
      closePanelSlot: vi.fn(),
      sessionWorkspace: { collapsed: true, onToggleCollapsed: vi.fn() },
    })),
    region: signal({
      readPanelHost: (slot: string) => (panelHosts.has(slot) ? {} : null),
      awaitPanelCommit: async () => undefined,
      activateTerminalHost: () => panelHosts.has("terminal"),
      deliverPanelEvent,
    }),
    isSlotShown: (slot: string) => layout().open === true && hosted(slot),
    commitSidebarLayout: vi.fn((next: SidebarLayout) => layout.set(next)),
    navigateMobileHost: vi.fn(),
    registerPanelToggles: (next: PanePanelToggles) => {
      toggles = next;
      return vi.fn();
    },
    requestBackgroundPanel: vi.fn(),
    openSessionCompanion: vi.fn(async () => true),
    openSessionDiscussionSlot: vi.fn(),
    openReview: vi.fn(),
    showSubagents: vi.fn(),
    showDashboard: vi.fn(),
    openProcesses: signal(undefined),
    sessionPresentation: computed(() => (mobile() ? "mobile" : "desktop")),
    usesMobileHost: mobile,
    mobileHost: signal(undefined),
    detailsView: signal({ open: vi.fn(), close: vi.fn() }),
    childRoster,
    resolveBoardView: signal({ hasBoard: false }),
    isBoardPanelAvailable: signal(false),
    dashboardDefaultMenuAction: signal(undefined),
    pageBoardWidgetMenu: signal(undefined),
    resolveSessionDiscussionAction: signal(null),
  };
  // SAFETY: the members above are all that the session features read from the panels.
  const panels = members as unknown as PanePanels & {
    navigateMobileHost: typeof members.navigateMobileHost;
  };

  const chat = createLiveChat({
    handlers: init.handlers,
    rows: init.rows,
    methods: init.methods,
    snapshot: init.snapshot,
    sessionKey: init.sessionKey,
    host: { sidebarLayout: layout(), chatRunError: null, ...init.host },
    hooks: {
      onConnectionChanged: hook("onConnectionChanged"),
      onConnected: hook("onConnected"),
      onSelectedSession: hook("onSelectedSession"),
      onSessionMessage: hook("onSessionMessage"),
      onEvent: hook("onEvent"),
    },
    join: ({ connectionBootstrap, engine, gateway, host }) => {
      TRACKED.forEach((key) => trackField(host, key));
      Object.defineProperty(host, "sidebarLayout", {
        get: () => layout(),
        set: (next: SidebarLayout) => layout.set(next),
      });
      host.updateSidebarLayout = vi.fn((next: SidebarLayout) => layout.set(next));
      host.applySettings = vi.fn((patch) => {
        host.settings = { ...host.settings, ...patch };
      });
      // SAFETY: the members of the application that the session features read.
      context = {
        gateway: Object.assign(gateway, { connect: vi.fn(), defer }),
        connectionBootstrap,
        sessions: host.sessions,
        agents,
        agentIdentity: store({ get: () => undefined }),
        agentSelection: store({ state: { selectedId: "main" } }),
        config,
        runtimeConfig,
        navigation,
        placementStartup,
        settingsAgentSelection: { set: vi.fn() },
        plugins: store({ registrations: () => [] }),
        theme: { settings: {} },
        overlays: { snapshot: { approvalQueue: [] } },
        basePath: "",
        resourceBasePath: "",
        navigate,
        ...init.context,
      } as unknown as ApplicationContext;

      const owner = computed(() => `${generation()}:${presented()}`);
      const captureConnectionScope = (): ChatPaneConnectionScope | null => {
        const { client, phase } = context.gateway.snapshot;
        return alive.value && client && phase === "connected"
          ? {
              context,
              state: host,
              client,
              generation: generation(),
              headerOutcomeOwner: owner(),
              sessions: context.sessions,
            }
          : null;
      };
      const isConnectionScopeCurrent: PaneCore["isConnectionScopeCurrent"] = (scope) =>
        alive.value &&
        scope.generation === generation() &&
        scope.client === context.gateway.snapshot.client &&
        context.gateway.snapshot.phase === "connected";
      const ownsHeaderOutcome = (key: string) => alive.value && presented() && key === owner();
      const publishHeaderError: PaneCore["publishHeaderError"] = (error, key, expected) => {
        if (key === undefined || ownsHeaderOutcome(key)) {
          errors.push({
            message: error instanceof Error ? error.message : String(error),
            expected: expected === true,
          });
        }
      };
      const paneMembers = {
        context,
        element: document.createElement("div"),
        host,
        inputs,
        run: engine,
        get live() {
          return chat.live;
        },
        alive: () => alive.value,
        active,
        presented,
        visuallyPresented: presented,
        mergedChrome: computed(() => inputs.viewport()?.mergedChrome === true),
        awaitDomCommit: async () => alive.value,
        connectedClient,
        connectionGeneration: generation,
        captureConnectionScope,
        isConnectionScopeCurrent,
        headerOutcomeOwner: owner,
        ownsHeaderOutcome,
        ownsHeaderOutcomeScope: (scope: ChatPaneConnectionScope) =>
          isConnectionScopeCurrent(scope) && ownsHeaderOutcome(scope.headerOutcomeOwner),
        publishHeaderError,
        mutationSignal: () => mutation.current.signal,
        draftSignal: () => draft.current.signal,
        title: computed(() => selectedChatSessionRow(host)?.label ?? "Main"),
        resolveChatReadTarget: signal(undefined),
        resourceSessionObservation: signal(null),
        archived: signal(false),
        transcriptSession: computed(() => ({ selectedSession: selectedChatSessionRow(host) })),
        catalogSession: signal(null),
        presence,
        ownsChatSnapshot: () => true,
        cachedSessionState,
        cachedSessionStatePending: cachedPending,
        cacheSessionState: (patch?: Partial<ChatSessionStateSnapshot>) =>
          cachedSessionState.update(
            (value) => ({ ...value, ...patch }) as ChatSessionStateSnapshot,
          ),
        transcriptHydrationPending: signal(false),
        sessionDetailsDeferred: signal(false),
        getHumanMentionAccess: signal(undefined),
        repository: signal({
          target: null,
          snapshot: undefined,
          dismissedIds: new Set<string>(),
        }),
        visibleDetailsPullRequests: signal([]),
        detailsProgressCardPresentation: signal(null),
        detailsProgressCardInitialLoading: signal(false),
        detailsProgressCardError: signal(undefined),
        showTaskProgress: signal(true),
        detailsOutputs: signal({ outputs: undefined }),
        details: signal({}),
        runStop: signal(undefined),
        placement: {
          movingKey: signal<string | null>(null),
          reclaimingKey: signal<string | null>(null),
          restartingKey: signal<string | null>(null),
          change: vi.fn(async () => undefined),
        },
        composer: { element: { focus: vi.fn(() => true), textarea: () => null } },
      };
      // SAFETY: the members above are all that the session features read from the pane.
      core = paneMembers as unknown as PaneCore;
      features = createPaneSessionFeatures(core, panels);
    },
  });

  onTestFinished(() => {
    alive.value = false;
  });
  Object.assign(chat.client, { gatewayUrl: "ws://gateway.test" });
  if (!features || !toggles) {
    throw new Error("The session features were not created");
  }
  return {
    ...chat,
    /** Reads the sessions list, as the sidebar does. */
    listSessions: async () => {
      await chat.sessions.refresh();
    },
    core,
    context,
    features,
    toggles,
    panels,
    inputs,
    presented,
    active,
    alive,
    presence,
    generation,
    cachedPending,
    cachedSessionState,
    errors,
    deferred,
    mutation,
    draft,
    layout,
    panelHosts,
    deliverPanelEvent,
    mobile,
    childRoster,
    agents,
    config,
    navigation,
    navigate,
    createPlacement: () => createPanePlacement(core),
  };
}
