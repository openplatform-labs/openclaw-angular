import { Component, DestroyRef, signal, type WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { resolveUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { onTestFinished, vi } from "vitest";
import type { ChatPaneInputs, PanePanelsCore } from "../../../../chat/contracts";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { createLiveChat, type LiveHandlers } from "../../live-events/testing/live-chat-fixture";
import { createPaneSidebarHandlers } from "../../pane/pane-sidebar";
import { projectChatFields } from "../../platform";
import { createPanePanels, type PanePanelsWithRegion } from "../create-pane-panels";
import { PANE_PANEL_VIEWS, type PanePanelData, type PanePanelViewSource } from "../panel-views";

/** Test support only. */
@Component({ selector: "test-panel-view", template: "" })
class PanelView {}

const TEST_SLOTS: readonly SidebarSlotId[] = [
  "browser",
  "context",
  "dashboard",
  "detail",
  "discussion",
  "processes",
  "subagents",
  "workspace",
];

type InputSignals = { [Key in keyof ChatPaneInputs]-?: WritableSignal<ChatPaneInputs[Key]> };

function paneInputs(values: Partial<ChatPaneInputs>): InputSignals {
  const defaults: Record<keyof ChatPaneInputs, unknown> = {
    paneId: "pane",
    presentationId: "pane-1",
    paneLabel: undefined,
    sessionKey: "agent:main:main",
    agentId: undefined,
    catalogProfileRelation: undefined,
    inputRegion: "page",
    compact: false,
    subagentReader: undefined,
    viewport: undefined,
    onboarding: false,
    active: true,
    presented: true,
    visuallyPresented: true,
    routeLoadingSkeleton: false,
    routeResolutionPending: false,
    routeFace: undefined,
    routeMessageId: undefined,
    dashboardExpanded: false,
    draft: undefined,
    focusComposer: false,
    ownsRouteComposer: false,
    workContext: undefined,
    workContextAttachment: undefined,
    mcpAppLaunch: undefined,
    chatMessagesBySession: undefined,
    sessionSnapshotStore: undefined,
    boardProvider: undefined,
    onFaceChange: undefined,
    onFocusPane: undefined,
    onPaneSessionChange: undefined,
    onSessionDeleted: undefined,
    onSplitDown: undefined,
    onSplitRight: undefined,
    onClosePane: undefined,
  };
  // SAFETY: each default has the type of its input, or is undefined where that is optional.
  return Object.fromEntries(
    Object.entries({ ...defaults, ...values }).map(([key, value]) => [key, signal(value)]),
  ) as unknown as InputSignals;
}

function store<T>(initial: T) {
  const listeners = new Set<() => void>();
  return {
    current: initial,
    publish(next: T) {
      this.current = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The panels of a pane on a scripted gateway, with the live events and the layout of a page. */
export async function createPanelsFixture(
  init: {
    handlers?: LiveHandlers;
    methods?: string[];
    rows?: GatewaySessionRow[];
    sessionKey?: string;
    inputs?: Partial<ChatPaneInputs>;
    mergedChrome?: boolean;
    paneWidth?: number;
    slots?: readonly PanePanelViewSource["slot"][];
    host?: Partial<ChatPageHost>;
    /** Stored layouts by session. */
    layouts?: ReturnType<typeof loadSettings>["sidebarSessionLayouts"];
  } = {},
) {
  // ui/src uses no storage in tests: its settings stay in memory from one test to the next.
  patchSettings({ sidebarSessionLayouts: init.layouts, boardSessionViews: undefined });
  let panels: PanePanelsWithRegion | undefined;
  const chat = createLiveChat({
    handlers: init.handlers,
    methods: init.methods,
    rows: init.rows,
    sessionKey: init.sessionKey,
    host: {
      terminalAvailable: false,
      browserPanelAvailable: false,
      sidebarContent: null,
      sessionWorkspaceReadDisabledReason: null,
      sessionWorktreeRemoved: false,
      basePath: "",
      handleSendChat: vi.fn(async () => true),
      ...init.host,
    },
    hooks: {
      onConnectionChanged: (change) => panels?.hooks.onConnectionChanged(change),
      onConnected: (client, isCurrent) => panels?.hooks.onConnected(client, isCurrent),
      onDisconnected: () => panels?.hooks.onDisconnected(),
      onAgentsLoaded: () => panels?.hooks.onAgentsLoaded(),
      onEvent: (event) => panels?.hooks.onEvent(event),
    },
  });
  const { host } = chat;
  const boardEvents = new Set<(event: GatewayEventFrame) => void>();
  Object.assign(chat.client, {
    addEventListener(listener: (event: GatewayEventFrame) => void) {
      boardEvents.add(listener);
      return () => boardEvents.delete(listener);
    },
  });
  // The fields that the page state tracks, besides those that the run engine tracks itself.
  projectChatFields(host, [
    "settings",
    "terminalAvailable",
    "browserPanelAvailable",
    "browserPanelUnavailableReason",
    "sidebarLayout",
    "sidebarContent",
  ]);
  const paneWidth = signal(init.paneWidth ?? 1400);
  Object.assign(host, createPaneSidebarHandlers(host, paneWidth));

  const element = document.createElement("openclaw-chat-pane");
  document.body.append(element);
  onTestFinished(() => element.remove());

  const theme = store(undefined);
  const plugins = store<unknown[]>([]);
  const runtimeConfig = store({});
  const selection = store({ selectedId: "main" as string | null });
  // SAFETY: these are the members that the panels read from the application context.
  const context = {
    gateway: chat.gateway.store,
    connectionBootstrap: chat.connectionBootstrap,
    sessions: chat.sessions,
    agents: { state: { agentsList: chat.agents.current.agentsList } },
    agentSelection: {
      intentRevision: 0,
      get state() {
        return selection.current;
      },
      subscribe: selection.subscribe,
    },
    theme: {
      get settings() {
        return loadSettings();
      },
      resolvedMode: "light",
      subscribe: theme.subscribe,
    },
    plugins: { registrations: () => plugins.current, subscribe: plugins.subscribe },
    chatSubmissions: createChatSubmissions(),
    runtimeConfig: {
      get state() {
        return runtimeConfig.current;
      },
      subscribe: runtimeConfig.subscribe,
    },
  } as unknown as PanePanelsCore["context"];

  const inputs = paneInputs({ sessionKey: host.sessionKey, ...init.inputs });
  const presented = signal(true);
  const attachments = signal<readonly ChatAttachment[]>([]);
  const parts = {
    active: signal(true),
    presented,
    visuallyPresented: signal(true),
    mergedChrome: signal(init.mergedChrome ?? false),
    paneWidth,
    composerShell: signal<HTMLElement | null>(null),
    title: signal("Main"),
    catalogSession: signal(null),
    connectionGeneration: signal(0),
    sessionDetailsDeferred: signal(false),
    openMessage: signal<((messageId: string) => void) | undefined>(undefined),
    details: signal({}),
    desktopTarget: signal(null),
    stagedAttachmentGatewayOwner: signal(chat.client),
    chatProps: signal({ messages: [], toolMessages: [], assistantName: "Claw", agents: [] }),
    requestSessionDetails: vi.fn(),
    publishHeaderError: vi.fn(),
  };
  let alive = true;
  const setAttachments = vi.fn((next: readonly ChatAttachment[]) => attachments.set(next));
  const focusComposer = vi.fn(() => true);
  // SAFETY: a stand-in with the members that the panels read.
  const core = {
    ...parts,
    context,
    element,
    host,
    inputs,
    run: chat.engine,
    live: chat.live,
    composer: { element: { focus: focusComposer }, attachments, setAttachments },
    alive: () => alive,
    awaitDomCommit: async () => {
      await Promise.resolve();
      return alive;
    },
    headerOutcomeOwner: signal("owner"),
    ownsHeaderOutcomeScope: () => alive && presented(),
    captureConnectionScope: () =>
      host.client && {
        context,
        state: host,
        client: host.client,
        generation: parts.connectionGeneration(),
        headerOutcomeOwner: "owner",
        sessions: chat.sessions,
      },
    resolveChatReadTarget: () => resolveUiConversationIdentity(host, host.sessionKey),
  } as unknown as PanePanelsCore;

  let data: PanePanelData | undefined;
  const injector = createPageInjector([
    ...(init.slots ?? TEST_SLOTS).map((slot) => ({
      provide: PANE_PANEL_VIEWS,
      multi: true,
      useValue: {
        slot,
        view: (given: PanePanelData) => {
          data = given;
          return { component: PanelView, inputs: { data } };
        },
      },
    })),
  ]);
  injector.get(DestroyRef).onDestroy(() => {
    alive = false;
  });
  const created = injector.runInContext(() => createPanePanels(core));
  panels = created;
  /** Runs effects, renders, and lets started requests answer. */
  const settle = async () => {
    for (let round = 0; round < 6; round += 1) {
      TestBed.tick();
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));
    }
    TestBed.tick();
  };
  await settle();

  return {
    ...parts,
    chat,
    host,
    inputs,
    core,
    element,
    context,
    panels: created,
    selection,
    plugins,
    boardEvents,
    attachments,
    setAttachments,
    focusComposer,
    settle,
    destroy: () => injector.destroy(),
    slots: () =>
      created.savedLayout().columns.flatMap((column) => column.panels.map((panel) => panel.slot)),
    definition: (slot: SidebarSlotId) =>
      created.definitions().find((definition) => definition.slot === slot),
    /** What the views get. */
    data(): PanePanelData {
      created.definitions();
      if (!data) {
        throw new Error("No panel has a view");
      }
      return data;
    },
    /** What the pane does when the reader leaves it for another session of the page. */
    present(next: boolean) {
      presented.set(next);
      created.presentedChanged(next);
    },
  };
}
