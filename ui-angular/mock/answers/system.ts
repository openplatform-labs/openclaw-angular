import { generateKeyPairSync } from "node:crypto";
import type {
  ConversationListResult,
  CronScratchGetResult,
  CronScratchSetResult,
  ExecApprovalsSnapshot,
  McpAuthLoginResult,
  McpAuthStatusResult,
  SystemsHistoryResult,
  TalkConfigResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import type { WebPushPreferencesResult } from "../../generated/repo/ui/src/app/web-push.runtime.d.ts";
import { mergePatch } from "./config.ts";
import {
  type Answers,
  DAY,
  digest,
  HOUR,
  isRecord,
  MINUTE,
  optionalText,
  type Params,
  Refusal,
  strings,
  text,
  type World,
} from "./kit.ts";

const GIB = 2 ** 30;
type Sample = SystemsHistoryResult["gateway"][number];
type Scratch = NonNullable<CronScratchGetResult["scratch"]>;

function samples(
  now: number,
  count: number,
  machine: { cores: number; load: number; memoryGib: number; diskGib: number },
): Sample[] {
  const { cores, load, memoryGib, diskGib } = machine;
  return Array.from({ length: count }, (_, index) => {
    const age = count - 1 - index;
    const busy = Math.min(cores, Math.max(0.1, load + Math.sin(age / 5) * load * 0.4));
    return {
      atMs: now - age * MINUTE,
      loadAverage: [busy, load, load * 0.9],
      memoryTotalBytes: memoryGib * GIB,
      memoryFreeBytes: Math.round(memoryGib * GIB * (0.35 + Math.cos(age / 9) * 0.05)),
      diskTotalBytes: diskGib * GIB,
      diskAvailableBytes: Math.round(diskGib * GIB * 0.6),
      networkRxBytes: 9_000_000_000 - age * 4_000_000,
      networkTxBytes: 4_000_000_000 - age * 1_000_000,
    };
  });
}

/** What the smaller pages read: machines, voice, notifications, automations and MCP. */
export function systemAnswers(world: World): Answers {
  const { now, prepared } = world;

  let triggers = ["openclaw", "computer"];

  // A browser checks that this is a point on the curve.
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const vapidPublicKey = publicKey
    .export({ type: "spki", format: "der" })
    .subarray(-65)
    .toString("base64url");
  const push: Omit<WebPushPreferencesResult, "effective"> = {
    durableIdentity: true,
    user: {
      categories: {
        approvalRequested: true,
        agentFinished: true,
        agentQuestion: true,
        humanMentioned: true,
        scheduledTaskFailed: true,
        accountSecurity: true,
      },
      detailLevel: "identified",
      sessionScope: "involving-me",
      quietHours: { enabled: false, startMinute: 22 * 60, endMinute: 7 * 60, timeZone: "Europe/Berlin" },
      agentIds: [],
    },
    device: { enabled: true, label: "This browser" },
  };
  const pushPreferences = (): WebPushPreferencesResult => {
    const { categories, ...device } = push.device;
    return {
      ...push,
      effective: {
        ...push.user,
        ...device,
        categories: { ...push.user.categories, ...categories },
      },
    };
  };

  const scratches = new Map<string, Scratch>([
    [
      "mock-cron-release-digest",
      {
        content: "Last digest: 14 changes.\nSkip changes that touch only tests.\n",
        revision: 3,
        updatedAtMs: now - DAY,
      },
    ],
  ]);
  const jobId = (params: Params) => optionalText(params, "id") ?? text(params, "jobId");
  const scratchOf = (id: string): CronScratchGetResult => {
    const scratch = scratches.get(id) ?? null;
    return { scratch, currentRevision: scratch?.revision ?? 0, maxBytes: 16_384 };
  };

  let approvals: ExecApprovalsSnapshot = {
    path: "/Users/demo/.openclaw/exec-approvals.json",
    exists: true,
    hash: digest("exec-approvals-0"),
    file: {
      version: 1,
      defaults: { security: "allowlist", ask: "on-miss", askFallback: "deny", autoAllowSkills: true },
      agents: {
        main: {
          allowlist: [
            {
              id: "allow-git-status",
              pattern: "/usr/bin/git",
              source: "allow-always",
              commandText: "git status",
              lastUsedAt: now - 3 * HOUR,
              lastUsedCommand: "git status --short",
            },
          ],
        },
      },
    },
    resolvedDefaults: {
      security: "allowlist",
      ask: "on-miss",
      askFallback: "deny",
      autoAllowSkills: true,
    },
  };

  type McpServer = McpAuthStatusResult["servers"][number];
  const mcp = new Map<string, McpServer["state"]>([
    ["context7", "authorized"],
    ["github", "requires-authorization"],
  ]);

  return {
    "systems.history": (params) => {
      const windowMs = typeof params.windowMs === "number" ? params.windowMs : HOUR;
      const count = Math.min(720, Math.max(2, Math.round(windowMs / MINUTE)));
      const at = Date.now();
      const nodeList = prepared["node.list"];
      const nodes = isRecord(nodeList) && Array.isArray(nodeList.nodes) ? nodeList.nodes : [];
      return {
        sampledAtMs: at,
        intervalMs: MINUTE,
        gateway: samples(at, count, { cores: 16, load: 3.2, memoryGib: 128, diskGib: 1024 }),
        nodes: nodes
          .filter((node) => isRecord(node) && node.connected === true)
          .map((node, index) => ({
            nodeId: String(node.nodeId),
            samples: samples(at, count, {
              cores: index === 0 ? 24 : 12,
              load: index === 0 ? 3.2 : 9,
              memoryGib: index === 0 ? 192 : 32,
              diskGib: index === 0 ? 2048 : 1024,
            }),
          })),
      } satisfies SystemsHistoryResult;
    },
    "voicewake.get": () => ({ triggers }),
    "voicewake.set": (params, emit) => {
      triggers = strings(params.triggers).map((trigger) => trigger.trim()).filter(Boolean);
      emit("voicewake.changed", { triggers });
      return { triggers };
    },
    "tts.status": () => ({
      enabled: true,
      auto: "off",
      provider: "openai",
      fallbackProviders: ["elevenlabs"],
      providerStates: [
        { id: "openai", label: "OpenAI", configured: true },
        { id: "elevenlabs", label: "ElevenLabs", configured: true },
      ],
    }),
    "talk.config": () =>
      ({
        config: {
          talk: {
            realtime: {
              provider: "openai",
              model: "gpt-realtime-2.1",
              voice: "marin",
              mode: "realtime",
              transport: "webrtc",
              brain: "agent-consult",
            },
          },
        },
      }) satisfies TalkConfigResult,
    "push.web.vapidPublicKey": () => ({ vapidPublicKey }),
    "push.web.subscribe": () => ({ subscriptionId: "mock-web-push" }),
    "push.web.unsubscribe": () => ({ removed: true }),
    "push.web.test": () => ({ ok: true, sent: 1 }),
    "push.web.preferences.get": pushPreferences,
    "push.web.preferences.set": (params) => {
      if (params.scope === "user") {
        push.user = mergePatch(push.user, params.preferences) as WebPushPreferencesResult["user"];
      } else {
        push.device = params.preferences as WebPushPreferencesResult["device"];
      }
      return pushPreferences();
    },
    "conversations.list": (params) => {
      const channel = optionalText(params, "channel");
      const conversation = (
        name: string,
        kind: "direct" | "group" | "channel",
        on: string,
        label: string,
      ) => ({
        conversationRef: `conv_${digest(`${on}${name}`).slice(0, 32)}`,
        channel: on,
        accountId: on === "discord" ? "team" : "default",
        kind,
        target: name,
        label,
        firstSeenAt: now - 40 * DAY,
        lastSeenAt: now - 2 * HOUR,
      });
      return {
        conversations: [
          conversation("channel:4711", "channel", "discord", "#openclaw-dev"),
          conversation("#engineering", "channel", "slack", "#engineering"),
          conversation("family@g.us", "group", "whatsapp", "Family"),
          conversation("@riley_example", "direct", "telegram", "Riley"),
        ].filter((entry) => !channel || entry.channel === channel),
      } satisfies ConversationListResult;
    },
    "cron.scratch.get": (params) => scratchOf(jobId(params)),
    "cron.scratch.set": (params) => {
      const id = jobId(params);
      const { currentRevision } = scratchOf(id);
      if (typeof params.expectedRevision === "number" && params.expectedRevision !== currentRevision) {
        return {
          ok: false,
          reason: "revision-conflict",
          currentRevision,
        } satisfies CronScratchSetResult;
      }
      if (typeof params.content === "string") {
        scratches.set(id, {
          content: params.content,
          revision: currentRevision + 1,
          updatedAtMs: Date.now(),
        });
      } else {
        scratches.delete(id);
      }
      return { ok: true, ...scratchOf(id) } satisfies CronScratchSetResult;
    },
    "exec.approvals.get": () => approvals,
    "exec.approvals.set": (params) => {
      if (params.baseHash !== undefined && params.baseHash !== approvals.hash) {
        throw new Refusal("exec approvals changed since last load; re-run and retry");
      }
      const file = params.file as ExecApprovalsSnapshot["file"];
      approvals = { ...approvals, file, hash: digest(JSON.stringify(file)) };
      return approvals;
    },
    "mcp.authStatus": () =>
      ({
        servers: [...mcp].map(([serverName, state]) => ({ serverName, state })),
      }) satisfies McpAuthStatusResult,
    "mcp.authLogin": (params) => {
      const serverName = text(params, "serverName");
      mcp.set(serverName, "authorized");
      const sessionId = optionalText(params, "sessionId");
      return (
        sessionId ? { sessionId, done: true, status: "done" } : { status: "authorized", serverName }
      ) satisfies McpAuthLoginResult;
    },
    "mcp.authLogout": (params) => {
      const serverName = text(params, "serverName");
      mcp.set(serverName, "requires-authorization");
      return { ok: true, serverName };
    },
    "mcp.events.list": (params) => ({
      serverName: text(params, "serverName"),
      events: [
        {
          name: "deployment.changed",
          description: "The status of a deployment changed.",
          payloadSchema: true,
          inputSchema: {
            type: "object",
            properties: { project: { type: "string", description: "Name of the project" } },
            required: ["project"],
          },
        },
      ],
    }),
  };
}
