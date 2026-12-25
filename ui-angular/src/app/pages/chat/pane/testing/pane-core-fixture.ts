import { signal, type WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import {
  CHAT_PANE_TAG,
  type ChatPaneHostElement,
  type ChatPaneInputs,
  type ChatPaneInputSignals,
} from "../../../../chat/contracts/chat-pane";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { attachChatPaneElement, createChatPane, type ChatPane } from "../index";
import { createPaneApplication, createStore, SESSION_ID, SESSION_KEY } from "./pane-state-fixture";

/** Test support only. */
export { SESSION_ID, SESSION_KEY, sessionRow } from "./pane-state-fixture";

type Inputs = {
  -readonly [Key in keyof ChatPaneInputSignals]: WritableSignal<ChatPaneInputs[Key]>;
};

const createInputs = (values: Partial<ChatPaneInputs>): Inputs => ({
  paneId: signal(values.paneId ?? "single"),
  presentationId: signal(values.presentationId ?? "single"),
  paneLabel: signal(values.paneLabel),
  sessionKey: signal(values.sessionKey ?? SESSION_KEY),
  agentId: signal(values.agentId),
  catalogProfileRelation: signal(values.catalogProfileRelation),
  inputRegion: signal(values.inputRegion ?? "page"),
  compact: signal(values.compact ?? false),
  subagentReader: signal(values.subagentReader),
  viewport: signal(values.viewport),
  onboarding: signal(values.onboarding ?? false),
  routeLoadingSkeleton: signal(values.routeLoadingSkeleton ?? false),
  routeResolutionPending: signal(values.routeResolutionPending ?? false),
  routeFace: signal(values.routeFace),
  routeMessageId: signal(values.routeMessageId),
  dashboardExpanded: signal(values.dashboardExpanded ?? false),
  draft: signal(values.draft),
  focusComposer: signal(values.focusComposer ?? false),
  ownsRouteComposer: signal(values.ownsRouteComposer ?? false),
  workContext: signal(values.workContext),
  workContextAttachment: signal(values.workContextAttachment),
  mcpAppLaunch: signal(values.mcpAppLaunch),
  chatMessagesBySession: signal(values.chatMessagesBySession),
  sessionSnapshotStore: signal(values.sessionSnapshotStore),
  boardProvider: signal(values.boardProvider),
  onFaceChange: signal(values.onFaceChange),
  onFocusPane: signal(values.onFocusPane),
  onPaneSessionChange: signal(values.onPaneSessionChange),
  onSessionDeleted: signal(values.onSessionDeleted),
  onSplitDown: signal(values.onSplitDown),
  onSplitRight: signal(values.onSplitRight),
  onClosePane: signal(values.onClosePane),
});

/** jsdom has no layout, so nothing ever reports a size. */
class IdleResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** The application of `createPaneApplication`, with what the whole pane reads besides. */
export function createChatPaneApplication(
  init: Parameters<typeof createPaneApplication>[0] & { context?: Record<string, unknown> } = {},
) {
  vi.stubGlobal("ResizeObserver", IdleResizeObserver);
  onTestFinished(() => void vi.unstubAllGlobals());
  const application = createPaneApplication({
    ...init,
    handlers: {
      "sessions.patch": ({ key }) => ({ ok: true, key, entry: { sessionId: SESSION_ID } }),
      "sessions.processes.list": () => ({ sessionId: SESSION_ID, processes: [], truncated: false }),
      ...init.handlers,
    },
  });
  const navigation = createStore({ sidebarEntries: [] as string[] });
  const plugins = createStore(undefined);
  const { context } = application;
  Object.assign(context, {
    navigate: vi.fn(),
    replace: vi.fn(),
    navigation: {
      get snapshot() {
        return navigation.current;
      },
      subscribe: navigation.subscribe,
      update: vi.fn(),
    },
    plugins: {
      registrations: () => [],
      selectedReplacement: () => undefined,
      subscribe: plugins.subscribe,
    },
    nativeChatDrafts: createStore(undefined),
    settingsAgentSelection: { set: vi.fn() },
    webPush: { snapshot: { supported: false }, subscribe: () => () => undefined },
    ...init.context,
  });
  Object.assign(context.runtimeConfig, {
    state: { connected: true },
    canPatch: true,
    ensureDisplayLoaded: async () => undefined,
  });
  Object.assign(context.placementStartup, { pause: vi.fn(), retry: vi.fn(), discard: vi.fn() });
  Object.assign(context.gateway, { connect: vi.fn(), defer: vi.fn(() => false) });

  const openChatPane = (options: Partial<ChatPaneInputs> = {}) => {
    const element = document.createElement(CHAT_PANE_TAG);
    document.body.append(element);
    const dispatched: Event[] = [];
    const dispatch = element.dispatchEvent.bind(element);
    element.dispatchEvent = (event) => {
      dispatched.push(event);
      return dispatch(event);
    };
    const inputs = createInputs({
      chatMessagesBySession: application.messageCache,
      onPaneSessionChange: vi.fn(() => true),
      onSessionDeleted: vi.fn(),
      onFocusPane: vi.fn(),
      ...options,
    });
    const injector = createPageInjector([{ provide: APPLICATION_CONTEXT, useValue: context }]);
    const pane: ChatPane = injector.runInContext(() => {
      const created = createChatPane({
        element,
        inputs,
        active: options.active ?? true,
        presented: options.presented ?? true,
        visuallyPresented: options.visuallyPresented ?? true,
      });
      attachChatPaneElement(element, created, inputs);
      return created;
    });
    const close = () => {
      if (!injector.destroyed) {
        injector.destroy();
      }
      element.remove();
    };
    onTestFinished(close);
    return {
      pane,
      core: pane.core,
      host: pane.core.host,
      inputs,
      injector,
      // SAFETY: attachChatPaneElement defined the members on it.
      element: element as unknown as ChatPaneHostElement,
      /** The types of the events that the pane dispatched on its element. */
      events: () => dispatched.map((event) => event.type),
      dispatched,
      close,
    };
  };

  return { ...application, navigation, openChatPane };
}

/** Lets the effects run, and the answers and modules arrive that are already on their way. */
export async function settle(): Promise<void> {
  for (let round = 0; round < 2; round += 1) {
    for (let turn = 0; turn < 4; turn += 1) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
    await vi.dynamicImportSettled();
  }
  TestBed.tick();
}

export type ChatPaneApplication = ReturnType<typeof createChatPaneApplication>;
export type OpenedChatPane = ReturnType<ChatPaneApplication["openChatPane"]>;
