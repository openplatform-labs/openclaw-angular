import { ApplicationRef, Component, input, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import type { AgentsListResult, GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { createApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import {
  overlaySettled,
  prepareJsdomForPopovers,
} from "../../../shared/floating/testing/popover-dom";
import { SessionActivityView, type SessionActivityViewProps } from "../feed/session-activity-view";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
Element.prototype.animate ??= () => ({ cancel: () => undefined }) as unknown as Animation;
// The images of a row are read when it comes into view, which jsdom never reports.
globalThis.IntersectionObserver ??= class implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [];
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
};

export function activitySettings(): ReturnType<typeof loadSettings> {
  return {
    ...loadSettings(),
    gatewayUrl: "wss://activity.example.test",
    token: "",
    sessionKey: "main",
    lastActiveSessionKey: "main",
  };
}

/** The context of the application with real capabilities on a gateway of the test. */
export function createActivityContext(
  gateway: ApplicationContext["gateway"],
  { agentsList, basePath = "" }: { agentsList?: AgentsListResult; basePath?: string } = {},
): ApplicationContext {
  const agents = createAgentCapability(gateway);
  if (agentsList) {
    agents.state.agentsList = agentsList;
  }
  const agentSelection = createAgentSelectionCapability(gateway, agents);
  const sessions = createSessionCapability(gateway, agentSelection);
  onTestFinished(() => {
    sessions.dispose();
    agentSelection.dispose();
    agents.dispose();
  });
  return {
    basePath,
    resourceBasePath: "",
    gateway,
    agents,
    agentIdentity: createAgentIdentityCapability(gateway),
    agentSelection,
    sessions,
    config: createApplicationConfigCapability({ resourceBasePath: "" }),
    navigate: vi.fn(),
    replace: vi.fn(),
    preload: vi.fn(async () => {}),
  } as unknown as ApplicationContext;
}

export function connectedContext(
  options: Parameters<typeof createActivityContext>[1] & { request?: GatewayRequestHandler } = {},
): ApplicationContext {
  const { request = async () => ({}), ...rest } = options;
  const { gateway } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
    }),
  );
  return createActivityContext(gateway, {
    agentsList: { defaultId: "main", mainKey: "main", scope: "per-sender", agents: [] },
    ...rest,
  });
}

export function profile(id: string, overrides: Partial<PresenceViewer> = {}): PresenceViewer {
  return {
    id,
    identity: { type: "profile", id },
    name: "Person",
    watchedSessions: [],
    ...overrides,
  };
}

export function row(
  key: string,
  owner: { id: string; label?: string },
  updatedAt: number,
  overrides: Partial<GatewaySessionRow> = {},
) {
  const actor = {
    type: "human" as const,
    ...owner,
    identity: { type: "profile" as const, id: owner.id },
  };
  return {
    key,
    kind: "direct",
    displayName: key,
    updatedAt,
    createdActor: actor,
    owner: { actor },
    ...overrides,
  } satisfies GatewaySessionRow;
}

export function roster(
  sessions: GatewaySessionRow[] = [
    { key: "main", kind: "direct", updatedAt: null, hasActiveRun: true },
    { key: "agent:other:work", kind: "direct", updatedAt: null, hasActiveRun: true },
  ],
): SessionsListResult {
  const defaults = { model: null, modelProvider: null, contextTokens: null };
  return { ts: 1, path: "", count: sessions.length, sessions, defaults };
}

export type ViewInput = Partial<SessionActivityViewProps> & { rows?: GatewaySessionRow[] };

export function viewProps({ rows = [], ...overrides }: ViewInput = {}): SessionActivityViewProps {
  return {
    filters: { personId: null, query: "", time: "7d" },
    searchInputValue: overrides.filters?.query ?? "",
    presenceViewers: [],
    result: {
      ...roster(rows),
      people: [
        { identity: { type: "profile", id: "online" }, label: "Online person", sessionCount: 1 },
        { identity: { type: "profile", id: "offline" }, label: "Offline person", sessionCount: 1 },
      ],
    },
    loading: false,
    retrying: false,
    onRetry: vi.fn(),
    onFiltersChange: vi.fn(),
    ...overrides,
  };
}

@Component({
  selector: "app-activity-view-host",
  imports: [SessionActivityView],
  template: `<app-session-activity-view [view]="view()" />`,
})
class ActivityViewHost {
  readonly view = input.required<SessionActivityViewProps>();
}

/** Renders the feed. `show` gives it other values, as the page does. */
export async function mountView(
  first: ViewInput = {},
  context: ApplicationContext = connectedContext(),
) {
  const { root, set, settle, destroy } = await mountPart(ActivityViewHost, context, {
    view: viewProps(first),
  });
  return {
    root,
    context,
    settle,
    destroy,
    show: (next: ViewInput) => set({ view: viewProps(next) }),
  };
}

/** Renders one component of the page in the document. */
export async function mountPart(
  component: Type<unknown>,
  context: ApplicationContext,
  inputs: Readonly<Record<string, unknown>> = {},
) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const fixture = TestBed.createComponent(component);
  const assign = (next: Readonly<Record<string, unknown>>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
  };
  const settle = async () => {
    await fixture.whenStable();
    await overlaySettled();
    await fixture.whenStable();
  };
  assign(inputs);
  fixture.autoDetectChanges();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  await settle();
  return {
    fixture,
    root,
    settle,
    set: async (next: Readonly<Record<string, unknown>>) => {
      assign(next);
      await settle();
    },
    destroy: () => fixture.destroy(),
  };
}

/** Renders what changed without waiting for anything. */
export const render = () => TestBed.inject(ApplicationRef).tick();

export const activityHello = (recoveryScope = "activity-owner-a"): GatewayHelloOk => ({
  type: "hello-ok",
  protocol: 1,
  auth: { role: "operator", scopes: ["operator.read"], recoveryScope },
});

export const inspectorHello = (recoveryScope?: string): GatewayHelloOk => ({
  ...activityHello(recoveryScope),
  features: { methods: ["audit.run.inspect"], events: [] },
});

export const activityResponse = (method: string, params: unknown): unknown =>
  method === "sessions.list"
    ? roster()
    : method === "agents.list"
      ? { defaultId: "main", mainKey: "main", scope: "per-sender", agents: [] }
      : method === "sessions.subscribe"
        ? { subscribed: true }
        : method === "sessions.messages.subscribe"
          ? params
          : {};

export const find = (root: ParentNode, selector: string) =>
  root.querySelector<HTMLElement>(selector);
export const all = (root: ParentNode, selector: string) => [
  ...root.querySelectorAll<HTMLElement>(selector),
];
export const text = (root: ParentNode | null | undefined, selector: string) =>
  root?.querySelector(selector)?.textContent.replace(/\s+/gu, " ").trim();
export const attr = (root: ParentNode, selector: string, name: string) =>
  root.querySelector(selector)?.getAttribute(name);
export const RUNNING = 'app-session-state-slot[data-state="running"]';
export const sessionSelector = (key: string, selector = "") =>
  `[data-activity-session="${key}"] ${selector}`.trim();
