import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ControlUiFocusLocation } from "@openclaw/session-url-contract";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { vi } from "vitest";
import { createGatewayFixture } from "../../../core/adapters/testing/gateway-fixture";
import type { BrowserSignInDialog } from "../../../core/bootstrap/browser-sign-in";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_ROUTER } from "../../../core/routing/application-router";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../../core/runtime/application-context.token";
import type { ApplicationRuntime } from "../../../core/runtime/application-runtime";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";

type PendingGateway = NonNullable<ApplicationRuntime["pendingGatewayConnection"]>;

export type RootFixtureOptions = {
  snapshot?: Partial<ApplicationGatewaySnapshot>;
  focusLocation?: ControlUiFocusLocation;
  documentMode?: ApplicationRuntime["documentMode"];
  pendingGateway?: Partial<PendingGateway>;
  start?: () => Promise<void>;
  startNative?: () => Promise<void>;
  warmBoot?: boolean;
  terminalEnabled?: boolean;
};

const store = <T>(read: T) => ({ ...read, subscribe: () => () => undefined });

/** Test support only. The stores around the root of the application, without any connection. */
export function setupRoot(options: RootFixtureOptions = {}) {
  const gateway = createGatewayFixture({
    phase: "stopped",
    hello: null,
    client: null,
    ...options.snapshot,
  });
  const connection = {
    gatewayUrl: "wss://saved.example",
    token: "saved-token",
    password: "",
    bootstrapToken: "",
  };
  const connect = vi.fn<ApplicationGateway["connect"]>();
  const hasStoredDeviceToken = vi.fn(() => false);
  Object.assign(gateway.gateway, { connection, connect, hasStoredDeviceToken });

  const routeListeners = new Set<() => void>();
  const matches = (routeId: RouteId | null) => (routeId ? [{ routeId }] : []);
  let routes = { status: "success", matches: matches("chat"), pendingMatches: matches(null) };
  const router = {
    getState: () => routes,
    subscribe: (listener: () => void) => {
      routeListeners.add(listener);
      return () => routeListeners.delete(listener);
    },
  };

  const pending = signal<PendingGateway | null>(
    options.pendingGateway
      ? {
          gatewayUrl: "wss://other.example:8443/gateway",
          token: null,
          bootstrapToken: "",
          bootstrapProfile: null,
          ...options.pendingGateway,
        }
      : null,
  );
  const signInDialog = signal<BrowserSignInDialog | null>(null);
  const runtime = {
    basePath: "/ui",
    documentMode: options.documentMode ?? null,
    focusLocation: options.focusLocation ?? null,
    gateway: gateway.gateway,
    config: store({ current: { terminalEnabled: options.terminalEnabled ?? false } }),
    theme: store({ settings: {} }),
    agentSelection: store({ state: { selectedId: null as string | null } }),
    browserSignIn: {
      dialog: signInDialog.asReadonly(),
      signIn: vi.fn(async () => undefined),
      check: vi.fn(async () => undefined),
      dismiss: vi.fn(() => signInDialog.set(null)),
      dispose: () => undefined,
    },
    get pendingGatewayConnection() {
      return pending();
    },
    confirmPendingGatewayConnection: vi.fn(() => pending.set(null)),
    cancelPendingGatewayConnection: vi.fn(() => pending.set(null)),
    warmBoot: options.warmBoot ?? false,
    start: vi.fn(options.start ?? (() => Promise.resolve())),
  };
  const navigate = vi.fn<ApplicationContext["navigate"]>();
  const lifetime = new AbortController();
  const activate = vi.fn();
  const context = {
    basePath: "/ui",
    gateway: gateway.gateway,
    navigate,
    lifecycleAbortSignal: lifetime.signal,
    sidebarAttention: { activate },
    sessions: store({ canonicalListRevision: 1, state: { result: {}, loading: false } }),
    agents: store({ state: { agentsError: null, agentsList: null, agentsLoading: false } }),
    agentSelection: { state: {} },
  };
  const setShell = vi.fn();
  const startNative = vi.fn(options.startNative ?? (() => Promise.resolve()));
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_RUNTIME, useValue: runtime },
      { provide: APPLICATION_GATEWAY, useValue: gateway.gateway },
      { provide: APPLICATION_ROUTER, useValue: router },
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_CONTEXT_OWNER, useValue: { context, setShell, startNative } },
    ],
  });
  return {
    gateway,
    connection,
    connect,
    hasStoredDeviceToken,
    runtime,
    navigate,
    lifetime,
    activate,
    setShell,
    signInDialog,
    openRoute(routeId: RouteId, status: "success" | "loading" = "success") {
      routes =
        status === "success"
          ? { status, matches: matches(routeId), pendingMatches: matches(null) }
          : { ...routes, status, pendingMatches: matches(routeId) };
      for (const listener of [...routeListeners]) {
        listener();
      }
    },
  };
}
