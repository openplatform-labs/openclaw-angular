import { signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { UsersSelfProfile } from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createGatewaySelfProfile } from "@ui/app/gateway-store.self-profile.ts";
import { onTestFinished, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { mount } from "../../../features/github-connections/testing/view-queries";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { ProfilePage } from "../profile.page";
import { createProfileGateway, profileClient } from "../state/testing/profile-fixture";

/** Test support only. */
export type Handlers = Record<string, (params: Record<string, unknown>) => unknown>;

export const ada: UsersSelfProfile = {
  id: "profile-1",
  displayName: "Ada",
  avatarMime: null,
  mergedInto: null,
  createdAt: 1,
  updatedAt: 2,
  emails: ["ada@example.test"],
  githubIdentity: null,
  hasAvatar: false,
};
export const adaUser = {
  id: ada.id,
  identity: { type: "profile" as const, id: ada.id },
  email: "ada@example.test",
  name: "Ada",
};

type Agent = { id: string; name?: string; identity?: Record<string, string> };
export type OpenOptions = {
  handlers?: Handlers;
  snapshot?: Partial<ApplicationGatewaySnapshot>;
  hash?: string;
  agents?: Agent[];
  upgrade?: { phase: string } & Record<string, unknown>;
  component?: Type<unknown>;
};

function createOwner<T extends object>(state: T) {
  const listeners = new Set<() => void>();
  return {
    state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(patch: Partial<T> = {}) {
      Object.assign(state, patch);
      listeners.forEach((listener) => listener());
      TestBed.tick();
    },
  };
}

/** The whole page against a gateway that answers with `handlers`. */
export function openProfile({
  handlers: overrides,
  snapshot,
  hash = "",
  agents: agentRows,
  upgrade = { phase: "hidden" },
  component = ProfilePage,
}: OpenOptions = {}) {
  // eslint-disable-next-line prefer-const -- The answers read it later.
  let gateway: ReturnType<typeof createProfileGateway>["gateway"];
  const handlers: Handlers = {
    "users.self": () => {
      if (!gateway.snapshot.selfUser) {
        throw new GatewayRequestError({ code: "FORBIDDEN", message: "Not a person" });
      }
      return { profile: ada };
    },
    "users.prefs.get": () => ({ status: "ok", entries: {} }),
    "users.prefs.set": () => ({ status: "ok" }),
    "users.listModelAccounts": () => ({ profileId: ada.id, accounts: [], links: [] }),
    "users.channelIdentity": () => ({ status: "ready", accounts: [] }),
    ...overrides,
  };
  const request = vi.fn((method: string, params?: unknown) => {
    const handler = handlers[method];
    if (!handler) throw new Error(`unexpected method: ${method}`);
    return handler((params ?? {}) as Record<string, unknown>);
  });
  const harness = createProfileGateway({
    client: profileClient(request),
    selfUser: adaUser,
    ...snapshot,
  });
  gateway = harness.gateway;
  const self = createGatewaySelfProfile({
    getSnapshot: () => gateway.snapshot,
    getConnection: () => gateway.connection,
    publish: (selfUser) => harness.publish({ selfUser }),
  });
  const connect = vi.fn();
  Object.assign(gateway, {
    connect,
    loadSelfProfile: self.load,
    readSelfProfile: self.read,
    invalidateSelfProfile: self.invalidate,
    updateSelfUser: (patch: object) => {
      const { selfUser } = gateway.snapshot;
      if (selfUser) harness.publish({ selfUser: { ...selfUser, ...patch } });
    },
  });

  const agents = {
    ...createOwner({
      agentsList: agentRows
        ? { defaultId: agentRows[0]?.id ?? "main", mainKey: "main", agents: agentRows }
        : null,
      agentsError: null as string | null,
      agentsLoading: false,
    }),
    ensureList: vi.fn(async () => null),
  };
  const config = createOwner({ uploadsEnabled: true, openclawIdEnabled: false });
  const router = createOwner({ location: { pathname: "/settings/profile", search: "", hash } });
  const upgrades = createOwner({ value: upgrade });
  const scopeUpgrade = {
    get state() {
      return upgrades.state.value;
    },
    subscribe: upgrades.subscribe,
    activate: vi.fn(),
    request: vi.fn(),
    retry: vi.fn(),
    cancel: vi.fn(),
  };
  const subscribe = () => () => {};
  const context = {
    gateway,
    resourceBasePath: "",
    basePath: "",
    agents,
    router: { getState: () => router.state, subscribe: router.subscribe },
    config: { current: config.state, subscribe: config.subscribe },
    agentIdentity: { get: () => null, ensure: async () => {}, subscribe },
    scopeUpgrade,
    runtimeConfig: { state: {}, subscribe, ensureLoaded: async () => undefined },
    settingsAgentSelection: createAgentSelectionCapability(
      gateway,
      // SAFETY: the selection reads the ids of the roster.
      agents as never,
      undefined,
      undefined,
      { requireConfiguredAgent: true },
    ),
  };
  const navigate = vi.fn();
  const confirm = vi.fn(async () => true);
  const location = signal({ pathname: "/settings/profile", search: "", hash });
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_RUNTIME, useValue: context },
      {
        provide: NavigationService,
        useValue: { location, navigate, href: (routeId: string) => `/${routeId}` },
      },
      { provide: DialogService, useValue: { confirm, dialogs: signal([]) } },
      {
        provide: ROUTE_PAGE,
        useValue: { location, connect: (next: RoutePageSource) => (route = next) },
      },
    ],
  });
  const page = mount(component, component === ProfilePage ? { routeId: "profile" } : {});
  onTestFinished(() => page.element.remove());

  const settled = (assertion: () => void) =>
    vi.waitFor(() => {
      TestBed.tick();
      assertion();
    });
  return {
    ...page,
    ...harness,
    handlers,
    request,
    connect,
    context,
    agents,
    config,
    scopeUpgrade,
    upgrade: (value: NonNullable<OpenOptions["upgrade"]>) => upgrades.publish({ value }),
    navigate,
    confirm,
    route: () => route!,
    settled,
    /** Waits until the profile can be edited. */
    ready: () => settled(() => expectReady(page.element)),
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      harness.publish(patch);
      TestBed.tick();
    },
    press(element: HTMLElement) {
      element.click();
      TestBed.tick();
    },
    go(next: string) {
      router.publish({ location: { ...router.state.location, hash: next } });
    },
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
  };
}

function expectReady(root: HTMLElement): void {
  const field = root.querySelector<HTMLElement & { disabled: boolean }>(
    ".identity-name-control cds-text-input",
  );
  if (!field || field.disabled) throw new Error("The profile is not ready");
}
