import { signal } from "@angular/core";
import { GATEWAY_SERVER_CAPS } from "@openclaw/gateway-protocol/frame-guards";
import type { SystemAgentChatResult } from "@openclaw/gateway-protocol";
import type {
  GatewayBrowserClient,
  GatewayEventFrame,
  GatewayEventListener,
} from "@ui/api/gateway.ts";
import type { AgentsListResult } from "@ui/api/types.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { onTestFinished, vi, type Mock } from "vitest";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import { createCustodianSurface, type CustodianConversation } from "../custodian-surface";

export const chatReply = (
  reply = "Ready",
  patch: Partial<SystemAgentChatResult> = {},
): SystemAgentChatResult => ({ sessionId: "custodian-session", reply, action: "none", ...patch });

/** From custodian-page.test-harness.ts, which mounts the Solid page and cannot be imported. */
export function createCustodianContext(
  request: Mock,
  methods: string[] = ["openclaw.chat"],
  options: { agentsList?: AgentsListResult; capabilities?: string[] } = {},
) {
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  onTestFinished(() => {
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });
  let health: unknown = { channels: {} };
  // SAFETY: the conversation uses only the request method of its client.
  const createClient = (handler: Mock) =>
    ({
      request: (method: string, ...args: unknown[]) =>
        method === "health"
          ? Promise.resolve(health)
          : method === "openclaw.chat.history" && !methods.includes(method)
            ? Promise.resolve({ turns: [] })
            : handler(method, ...args),
    }) as unknown as GatewayBrowserClient;
  const snapshot = createApplicationGatewaySnapshot({
    client: createClient(request),
    phase: "connected",
    hello: {
      type: "hello-ok",
      protocol: 1,
      auth: { role: "operator", scopes: ["operator.admin"] },
      features: {
        methods,
        capabilities: options.capabilities ?? [GATEWAY_SERVER_CAPS.SYSTEM_AGENT_WIZARD_CANCEL],
      },
    },
    assistantAgentId: "main",
    sessionKey: "main",
  });
  const eventListeners = new Set<GatewayEventListener>();
  const connection = {
    gatewayUrl: "ws://gateway.test/control",
    token: "",
    bootstrapToken: "",
    password: "",
  };
  const { gateway, publish } = createApplicationGateway(snapshot);
  Object.assign(gateway, {
    connection,
    subscribeEvents: (listener: GatewayEventListener) => {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
  });
  const routeListeners = new Set<() => void>();
  // SAFETY: the owners that the conversation and its stores read.
  const context = {
    gateway,
    router: {
      getState: () => ({ location: { pathname: window.location.pathname } }),
      subscribe: (listener: () => void) => {
        routeListeners.add(listener);
        return () => routeListeners.delete(listener);
      },
    },
    agents: {
      state: {
        agentsList: options.agentsList ?? {
          defaultId: "main",
          mainKey: "main",
          scope: "global",
          agents: [{ id: "main", model: { primary: "openai/gpt-5.5" } }],
        },
      },
      subscribe: () => () => {},
      refreshList: vi.fn(),
    },
    agentSelection: { state: { selectedId: "main" }, subscribe: () => () => {} },
    basePath: "",
    navigate: vi.fn(),
    replace: vi.fn(),
  } as unknown as ApplicationContext;
  return {
    context,
    createClient,
    setGatewaySnapshot: (patch: Partial<ApplicationGatewaySnapshot>) =>
      publish({ ...gateway.snapshot, ...patch }),
    setGatewayToken: (value: string) => {
      connection.token = value;
    },
    setPathname(pathname: string) {
      window.history.replaceState({}, "", pathname);
      routeListeners.forEach((listener) => listener());
    },
    emitHealth(payload: unknown) {
      health = payload;
      const event = { event: "health", payload } as GatewayEventFrame;
      eventListeners.forEach((listener) => listener(event));
    },
  };
}

export function mountSurface(
  context: ApplicationContext,
  options: { onboarding?: boolean; newAgentIntent?: boolean; store?: CustodianSessionStore } = {},
) {
  const inputs = {
    store: signal(options.store ?? new CustodianSessionStore()),
    onboarding: signal(options.onboarding ?? false),
    newAgentIntent: signal(options.newAgentIntent ?? false),
  };
  const view = { focusComposer: vi.fn(), revealLatest: vi.fn() };
  const mounted = createRoot((unmount) => ({
    surface: createCustodianSurface({ context, ...inputs, view }),
    unmount,
  }));
  flush();
  return { ...mounted, inputs, view, store: inputs.store };
}

/** What a reader of the transcript sees: its rows, cards and notices. */
export function visibleText(surface: CustodianConversation): string {
  flush();
  const rows = surface
    .entries()
    .flatMap(({ group, earlierDivider, question, wizard }) => [
      ...(group?.messages.map(({ message }) => (message as { content: string }).content) ?? []),
      earlierDivider?.label,
      question?.question,
      wizard && [wizard.title, wizard.step.message].join(" "),
    ]);
  return [...rows, surface.error()?.message, surface.transcriptStatus().error]
    .filter(Boolean)
    .join("\n");
}

export const latestCard = (surface: CustodianConversation) => {
  flush();
  return surface.entries().findLast((entry) => entry.question)?.question ?? null;
};
export const latestWizard = (surface: CustodianConversation) => {
  flush();
  return surface.entries().findLast((entry) => entry.wizard)?.wizard ?? null;
};
export const composer = (surface: CustodianConversation) => {
  flush();
  return surface.composer();
};
