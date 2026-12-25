import type { SystemAgentChatResult, SystemChangeEntry } from "@openclaw/gateway-protocol";
import { GATEWAY_SERVER_CAPS } from "@openclaw/gateway-protocol/frame-guards";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { createChannelCapability } from "@ui/lib/channels/index.ts";
import type { SetupAutoResult } from "@ui/pages/custodian/custodian-auto-setup.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
  normalizeApplicationContext,
} from "@ui/test-helpers/application-context-fixtures.ts";

/** Applications of the custodian for the gallery. Every state has a gateway of its own. */

export const noop = () => undefined;
export const never = () => new Promise<never>(noop);
const MINUTE = 60_000;
export const NOW = Date.now();

export type Answers = Readonly<Record<string, (params: Record<string, unknown>) => unknown>>;
export type GalleryApplication = ReturnType<typeof createGalleryApplication>;

export const reply = (
  text: string,
  patch: Partial<SystemAgentChatResult> = {},
): SystemAgentChatResult => ({
  sessionId: "gallery",
  reply: text,
  action: "none",
  ...patch,
});
/** Rejects a request, with what a person would read. */
export const fail = (message: string) => (): never => {
  throw new Error(message);
};

export function createGalleryApplication(
  answers: Answers,
  options: { model?: boolean; scopes?: string[] } = {},
) {
  const request = async (
    method: string,
    params: Record<string, unknown>,
    sending?: { onSent?: () => void },
  ) => {
    const answer = answers[method];
    if (answer) {
      sending?.onSent?.();
      return answer(params ?? {});
    }
    return method === "health"
      ? { channels: {} }
      : method === "openclaw.chat.history"
        ? { turns: [] }
        : never();
  };
  const { gateway, publish, publishEvent } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      // SAFETY: the parts on show use only the request method.
      client: { request } as unknown as GatewayBrowserClient,
      phase: "connected",
      hello: {
        type: "hello-ok",
        protocol: 1,
        auth: { role: "operator", scopes: options.scopes ?? ["operator.admin"] },
        features: {
          methods: Object.keys(answers),
          capabilities: [GATEWAY_SERVER_CAPS.SYSTEM_AGENT_WIZARD_CANCEL],
        },
      },
      assistantAgentId: "main",
      sessionKey: "agent:main:main",
    }),
  );
  const quiet = () => () => undefined;
  const model = options.model === false ? undefined : { primary: "openai/gpt-5.5" };
  // SAFETY: the owners that these pages read.
  const context = normalizeApplicationContext({
    basePath: "",
    resourceBasePath: "",
    gateway,
    router: { getState: () => ({ location: { pathname: "/custodian" } }), subscribe: quiet },
    agents: {
      state: {
        agentsList: {
          defaultId: "main",
          mainKey: "main",
          scope: "global",
          agents: [{ id: "main", model }],
        },
      },
      subscribe: quiet,
      refreshList: async () => undefined,
    },
    agentSelection: { state: { selectedId: "main" }, subscribe: quiet },
    agentIdentity: {
      get: () => null,
      entries: () => [],
      ensure: async () => undefined,
      subscribe: quiet,
    },
    config: { current: {}, subscribe: quiet },
    runtimeConfig: {
      state: { configSnapshot: null, configLoading: false, lastError: null },
      ensureDisplayLoaded: async () => undefined,
      subscribe: quiet,
    },
    sessions: { state: { result: null }, subscribe: quiet },
    overlays: {
      snapshot: { approvalQueue: [], approvalErrors: new Map(), updateRunning: false },
      subscribe: quiet,
    },
    navigate: noop,
    replace: noop,
  } as unknown as ApplicationContext);
  const channels = createChannelCapability(gateway);
  Object.assign(context, { acquireChannels: () => channels });
  return {
    context,
    publishEvent,
    update: (patch: Partial<ApplicationGatewaySnapshot>) =>
      publish({ ...gateway.snapshot, ...patch }),
  };
}

export const GREETING =
  "Hello. I look after this OpenClaw.\n\n- The gateway runs version **2026.12.1**\n- Two messaging apps are connected\n- The last backup is from this morning";

export const NO_CHANNELS: ChannelsStatusSnapshot = {
  ts: NOW,
  channelOrder: ["telegram"],
  channelLabels: { telegram: "Telegram" },
  channels: { telegram: { configured: false, running: false, connected: false } },
  channelAccounts: { telegram: [] },
  channelDefaultAccountId: {},
};

const change = (
  id: string,
  minutes: number,
  source: SystemChangeEntry["source"],
  summary: string,
  patch: Partial<SystemChangeEntry> = {},
): SystemChangeEntry => ({
  id,
  at: NOW - minutes * MINUTE,
  kind: "config-write",
  source,
  summary,
  ...patch,
});
export const CHANGES: SystemChangeEntry[] = [
  change("1", 4, "system-agent", "Set config messages.responsePrefix", {
    kind: "operation",
    changedPaths: ["messages.responsePrefix"],
  }),
  change("2", 95, "external", "Configuration edited outside OpenClaw", {
    kind: "external-edit",
    invalid: true,
    opaqueChange: true,
  }),
  change("3", 60 * 26, "plugin-install", "Plugin installation updated: example-plugin", {
    changedPaths: [
      "plugins.entries.example-plugin.enabled",
      "plugins.entries.example-plugin.config.aSettingWithANameThatIsMuchLongerThanItsRow",
    ],
  }),
];

const candidate = (kind: string, label: string, modelRef: string) => ({
  kind,
  label,
  modelRef,
  detail: "Available",
});
export const setupResult = (patch: Partial<SetupAutoResult> = {}): SetupAutoResult => ({
  status: "activated",
  selected: candidate("codex", "ChatGPT", "openai/gpt-5.5"),
  alternatives: [
    candidate("ollama", "Local model", "ollama/qwen3"),
    candidate("claude", "Claude", "anthropic/claude-sonnet"),
  ],
  attempts: [],
  installedPlugins: [],
  ...patch,
});
