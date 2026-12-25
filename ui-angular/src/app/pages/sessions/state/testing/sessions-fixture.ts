import {
  Component,
  createEnvironmentInjector,
  EnvironmentInjector,
  type EnvironmentProviders,
  type Provider,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { GatewayBrowserClient, GatewayEventFrame } from "@ui/api/gateway.ts";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { createGatewayDeferredIntents } from "@ui/app/gateway-store.deferred-intents.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import {
  gatewayHelloForMethods,
  SESSION_MUTATION_TEST_METHODS,
} from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, onTestFinished, vi } from "vitest";
import type { ConfirmDialogRef, InputDialogRef } from "../../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";
import { ToastHostElement } from "../../../../core/toasts/toast-host.element";
import { SessionPlacementChoice } from "../operations/placement-choice";
import { provideSessionPlacementDialog } from "../operations/placement-picker";
import { SESSIONS_APPLICATION_CONTEXT } from "../sessions-context";
import { SessionsPageStore } from "../sessions-page.store";

/** Test support only. A real session capability over a scripted gateway. */
export type Handler = (params: Record<string, unknown>) => unknown;

export function sessionRow(key: string, extra: Partial<GatewaySessionRow> = {}): GatewaySessionRow {
  return {
    key: `agent:main:${key}`,
    sessionId: `${key}-id`,
    kind: "direct",
    updatedAt: 1,
    ...extra,
  };
}

export function sessionsResult(
  sessions: GatewaySessionRow[],
  extra: Partial<SessionsListResult> = {},
): SessionsListResult {
  return {
    ts: 1,
    path: "(multiple)",
    count: sessions.length,
    defaults: { modelProvider: null, model: null, contextTokens: null },
    sessions,
    ...extra,
  };
}

function listeners<T>() {
  const entries = new Set<(value: T) => void>();
  return {
    subscribe: (listener: (value: T) => void) => {
      entries.add(listener);
      return () => entries.delete(listener);
    },
    emit: (value: T) => [...entries].forEach((listener) => listener(value)),
  };
}

export function createSessionsFixture(handlers: Record<string, Handler>, selectedId = "main") {
  const request = vi.fn(async (method: string, params: unknown = {}): Promise<unknown> => {
    const handler = handlers[method];
    if (!handler) {
      throw new Error(`Unexpected request: ${method}`);
    }
    return handler(params as Record<string, unknown>);
  });
  handlers["sessions.subscribe"] ??= () => ({ subscribed: true });
  handlers["sessions.groups.list"] ??= () => ({ groups: [] });
  handlers["sessions.groups.defaults"] ??= () => ({ defaults: [] });
  // SAFETY: the page and the session capability only call request() on it.
  const client = { request } as unknown as GatewayBrowserClient;
  const gatewayChanges = listeners<ApplicationGatewaySnapshot>();
  const events = listeners<GatewayEventFrame>();
  let snapshot: ApplicationGatewaySnapshot = {
    client,
    phase: "connected",
    offlineStable: false,
    hello: gatewayHelloForMethods(SESSION_MUTATION_TEST_METHODS),
    canvasPluginSurfaceUrl: null,
    assistantAgentId: "main",
    sessionKey: "agent:main:main",
    lastError: null,
    lastErrorCode: null,
  };
  const gateway = {
    connectionRevision: 0,
    get snapshot() {
      return snapshot;
    },
    eventLog: [],
    setSessionKey: vi.fn(),
    subscribe: gatewayChanges.subscribe,
    subscribeEvents: events.subscribe,
    subscribeEventLog: () => () => undefined,
  } as unknown as ApplicationContext["gateway"];
  const selectionChanges = listeners<void>();
  const selectionState: { selectedId: string | null; scopeId: string | null } = {
    selectedId,
    scopeId: selectedId,
  };
  const sessions = createSessionCapability(gateway, {
    state: { selectedId },
    subscribe: () => () => undefined,
  });
  const navigationChanges = listeners<unknown>();
  let preferences: ApplicationContext["navigation"]["snapshot"] = {
    navCollapsed: false,
    navWidth: 258,
    sidebarEntries: [],
    pinnedAgentIds: [],
  };
  const quiet = { subscribe: () => () => undefined };
  const navigate = vi.fn();
  const context = {
    basePath: "",
    gateway,
    sessions,
    navigation: {
      get snapshot() {
        return preferences;
      },
      update(patch: Partial<typeof preferences>) {
        preferences = { ...preferences, ...patch };
        navigationChanges.emit(undefined);
      },
      subscribe: navigationChanges.subscribe,
    },
    placementStartup: { pause: vi.fn() },
    connectionBootstrap: { run: (_key: object, load: () => Promise<unknown>) => load() },
    agents: { ...quiet, state: { agentsList: null } },
    agentIdentity: { ...quiet, get: () => undefined, ensure: vi.fn() },
    agentSelection: {
      state: selectionState,
      intentRevision: 0,
      set: vi.fn(),
      setScope: vi.fn(),
      subscribe: selectionChanges.subscribe,
    },
    plugins: { ...quiet, registrations: () => [], reportError: vi.fn() },
    navigate,
    preload: vi.fn(),
  } as unknown as ApplicationContext;
  const emit = (patch: Partial<ApplicationGatewaySnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    gatewayChanges.emit(snapshot);
  };
  return {
    context,
    sessions,
    request,
    client,
    navigate,
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    emit,
    /** Another handshake: more methods, or other scopes than the default operator.admin. */
    allow({ methods = [], scopes }: { methods?: readonly string[]; scopes?: readonly string[] }) {
      emit({
        hello: gatewayHelloForMethods([...SESSION_MUTATION_TEST_METHODS, ...methods], scopes),
      });
    },
    /** Lets writes wait for the next connection, as the application gateway does. */
    attachOfflineQueue() {
      Object.assign(client, { recoveryScope: "page-sessions", recoveryScopeReady: true });
      const queue = createGatewayDeferredIntents({
        snapshot: () => snapshot,
        connectionRevision: () => 0,
        isStopped: () => false,
        publish: emit,
      });
      Object.assign(gateway, { defer: queue.defer });
      onTestFinished(() => queue.discard());
      return queue;
    },
    changeScope(scopeId: string | null) {
      selectionState.scopeId = scopeId;
      selectionChanges.emit();
    },
  };
}

export type SessionsFixture = ReturnType<typeof createSessionsFixture>;

export function configureSessionsPage(
  fixture: Pick<SessionsFixture, "context">,
  providers: (Provider | EnvironmentProviders)[] = [provideRouter([])],
) {
  TestBed.configureTestingModule({
    providers: [
      ...providers,
      provideUiDialogs(),
      { provide: SESSIONS_APPLICATION_CONTEXT, useValue: fixture.context },
    ],
  });
}

/** Creates the store in an injector of its own, as the page component does. */
export function openPage(
  fixture: SessionsFixture,
  providers: (Provider | EnvironmentProviders)[] = [],
) {
  configureSessionsPage(fixture, [provideRouter([]), ...providers]);
  const injector = createEnvironmentInjector(
    [SessionsPageStore],
    TestBed.inject(EnvironmentInjector),
  );
  const store = injector.get(SessionsPageStore);
  const close = () => {
    if (!injector.destroyed) {
      injector.destroy();
    }
  };
  onTestFinished(() => {
    close();
    fixture.sessions.dispose();
  });
  return { store, close };
}

export async function openLoadedPage(...args: Parameters<typeof openPage>) {
  const page = openPage(...args);
  await vi.waitFor(() => {
    if (!page.store.result() || page.store.refreshing()) {
      throw new Error("The list is still loading");
    }
  });
  return page;
}

export const shownKeys = (store: SessionsPageStore) =>
  store.result()?.sessions.map((row) => row.key);

/** Installs what jsdom and the storage guard in ui/src need, and restores it after each test. */
export function useSessionsTestEnvironment() {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
    Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
  });
}

async function nextDialog() {
  const dialogs = TestBed.inject(DialogService);
  return vi.waitFor(() => {
    const dialog = dialogs.active();
    if (!dialog) {
      throw new Error("No dialog is open");
    }
    return dialog;
  });
}

export async function confirmDialog(): Promise<ConfirmDialogRef> {
  const dialog = await nextDialog();
  if (dialog.kind !== "confirm") {
    throw new Error(`Expected a confirm dialog, got ${dialog.kind}`);
  }
  return dialog;
}

@Component({ template: "" })
class PlacementView {}

/** For openPage: lets a session ask for its destination. See placementChoice. */
export const placementDialog = provideSessionPlacementDialog(PlacementView);

export async function placementChoice(): Promise<SessionPlacementChoice> {
  const dialog = await nextDialog();
  if (dialog.kind !== "custom" || !(dialog.data instanceof SessionPlacementChoice)) {
    throw new Error(`Expected a destination dialog, got ${dialog.kind}`);
  }
  const choice = dialog.data;
  await vi.waitFor(() => {
    if (choice.status() !== "ready") {
      throw new Error("The destinations are still loading");
    }
  });
  return choice;
}

export async function inputDialog(): Promise<InputDialogRef> {
  const dialog = await nextDialog();
  if (dialog.kind !== "input") {
    throw new Error(`Expected an input dialog, got ${dialog.kind}`);
  }
  return dialog;
}

export function mountToasts() {
  const host = new ToastHostElement();
  document.body.append(host);
  onTestFinished(() => host.remove());
  const undoToast = () =>
    vi.waitFor(() => {
      const entry = host.toasts.find(({ active, options }) => active && options.actionLabel);
      if (!entry) {
        throw new Error("No undo toast");
      }
      return entry;
    });
  return {
    host,
    undo: async () => (await undoToast()).options.onAction?.(),
    dismiss: async () => (await undoToast()).options.onDismiss?.("dismiss"),
  };
}
