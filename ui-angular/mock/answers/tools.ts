import type {
  ToolsCatalogResult,
  ToolsEffectiveResult,
  ToolsGitHubAuthorizePollResult,
  ToolsGitHubAuthorizeStartResult,
  ToolsGitHubStatusResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  digest,
  HOUR,
  isRecord,
  MINUTE,
  optionalText,
  type Params,
  strings,
  text,
  type World,
} from "./kit.ts";

type Profile = ToolsCatalogResult["profiles"][number]["id"];
type Group = ToolsCatalogResult["groups"][number];
type Tool = Group["tools"][number];

const tool = (
  id: string,
  description: string,
  defaultProfiles: Profile[] = ["coding", "full"],
  more: Partial<Tool> = {},
): Tool => ({ id, label: id, description, source: "core", defaultProfiles, ...more });

const EVERY: Profile[] = ["minimal", "coding", "messaging", "full"];
const TALK: Profile[] = ["coding", "messaging", "full"];

const GROUPS: Group[] = [
  {
    id: "fs",
    label: "Files",
    source: "core",
    tools: [
      tool("read", "Read a file from the workspace", undefined, {
        risk: "low",
        tags: ["files", "read-only"],
        fullDescription:
          "Reads a file and returns its content with line numbers. Large files are returned in parts.",
        parameters: [
          {
            name: "path",
            required: true,
            type: "string",
            description: "Path relative to the workspace.",
          },
          { name: "offset", required: false, type: "number", description: "First line to return." },
        ],
      }),
      tool("write", "Create or overwrite a file", undefined, { risk: "high", tags: ["files"] }),
      tool("edit", "Change a part of a file", undefined, { risk: "medium", tags: ["files"] }),
      tool("apply_patch", "Change several files with one patch", undefined, { risk: "medium" }),
    ],
  },
  {
    id: "runtime",
    label: "Runtime",
    source: "core",
    tools: [
      tool("exec", "Run a shell command on the Gateway or on a paired device", undefined, {
        risk: "high",
        parameters: [{ name: "command", required: true, type: "string" }],
      }),
      tool("process", "Look after commands in the background", undefined, { risk: "medium" }),
    ],
  },
  {
    id: "web",
    label: "Web",
    source: "core",
    tools: [
      tool("web_search", "Search the web", TALK, { risk: "low" }),
      tool("web_fetch", "Read a web page", TALK, { risk: "low" }),
      tool("browser", "Work in a web browser", undefined, { risk: "medium" }),
    ],
  },
  {
    id: "memory",
    label: "Memory",
    source: "core",
    tools: [
      tool("memory_search", "Search what the agent wrote down", TALK, { risk: "low" }),
      tool("memory_get", "Read one memory", TALK, { risk: "low" }),
    ],
  },
  {
    id: "sessions",
    label: "Sessions",
    source: "core",
    tools: [
      tool("session_status", "Show the model, the context and the cost of a session", EVERY),
      tool("sessions_list", "List sessions", TALK),
      tool("sessions_send", "Send a message to another session", TALK),
      tool("sessions_spawn", "Start a sub-agent", undefined, { risk: "medium" }),
    ],
  },
  {
    id: "messaging",
    label: "Messaging",
    source: "core",
    tools: [tool("message", "Send a message to a channel", ["messaging", "full"], { risk: "high" })],
  },
  {
    id: "automation",
    label: "Automation",
    source: "core",
    tools: [
      tool("cron", "Create and change scheduled tasks"),
      tool("gateway", "Read and change the configuration of the Gateway", ["full"], {
        risk: "high",
      }),
    ],
  },
  {
    id: "plugin:voice-call",
    label: "Voice call",
    source: "plugin",
    pluginId: "voice-call",
    tools: [
      tool("voice_call", "Start a phone call", [], {
        source: "plugin",
        pluginId: "voice-call",
        optional: true,
        risk: "high",
      }),
    ],
  },
];

const PROFILES: ToolsCatalogResult["profiles"] = [
  { id: "minimal", label: "Minimal" },
  { id: "coding", label: "Coding" },
  { id: "messaging", label: "Messaging" },
  { id: "full", label: "Full" },
];

type Policy = { profile: Profile; source: string; allow: string[]; deny: string[] };

const GITHUB_SYSTEM = {
  source: "system-detected",
  credentialKind: "native",
  credentialState: "available",
  account: { login: "octo-riley" },
  gitAuthor: { name: "Riley", email: "riley@example.com" },
  evidence: "github-api",
  accessExpiresAtMs: null,
  refreshState: "not_applicable",
  oauthScopes: ["repo", "workflow"],
  repositoryGrants: "unknown",
} satisfies ToolsGitHubStatusResult["effective"];

type GitHubIdentity = ToolsGitHubStatusResult["effective"];

/** The GitHub account of the Gateway, and of agents that have their own. */
function gitHubAnswers(): Answers {
  const chosen = new Map<string, GitHubIdentity>();
  let authorization: { requestId: string; scope: string; polls: number } | undefined;
  const keyOf = (params: Params) =>
    params.scope === "agent" ? `agent:${text(params, "agentId")}` : "system";
  const status = (agentId: string, scope: "system" | "agent"): ToolsGitHubStatusResult => {
    const system = chosen.get("system");
    const own = chosen.get(`agent:${agentId}`);
    const selected = scope === "agent" ? own : system;
    return {
      agentId,
      selectedScope: scope,
      selected: {
        scope,
        configured: selected !== undefined,
        identity: selected ?? (scope === "agent" ? null : GITHUB_SYSTEM),
      },
      effective: own ?? system ?? GITHUB_SYSTEM,
    };
  };
  const scopeOf = (value: unknown) => (value === "agent" ? "agent" : "system");
  const connected = (
    scope: "system" | "agent",
    kind: "managed-oauth" | "managed-pat",
    author: Partial<GitHubIdentity["gitAuthor"]> = {},
  ): GitHubIdentity => ({
    ...GITHUB_SYSTEM,
    source: scope === "agent" ? "agent-override" : "system-configured",
    credentialKind: kind,
    account: { login: "openclaw-mock-bot" },
    gitAuthor: { name: "OpenClaw Mock", email: "bot@example.com", ...author },
    accessExpiresAtMs: kind === "managed-oauth" ? Date.now() + 8 * HOUR : null,
    refreshState: kind === "managed-oauth" ? "available" : "not_applicable",
  });

  return {
    "tools.github.status": (params) =>
      status(optionalText(params, "agentId") ?? "main", scopeOf(params.selectedScope)),
    "tools.github.configure": (params) => {
      const scope = scopeOf(params.scope);
      if (params.mode === "inherit") {
        chosen.delete(keyOf(params));
      } else {
        const author = isRecord(params.gitAuthor) ? params.gitAuthor : {};
        chosen.set(
          keyOf(params),
          connected(scope, "managed-pat", {
            ...(typeof author.name === "string" ? { name: author.name } : {}),
            ...(typeof author.email === "string" ? { email: author.email } : {}),
          }),
        );
      }
      return status(text(params, "agentId"), scope);
    },
    "tools.github.authorize.start": (params) => {
      const requestId = `github-device-${digest(String(Date.now())).slice(0, 32)}`;
      authorization = { requestId, scope: keyOf(params), polls: 0 };
      return {
        requestId,
        userCode: "WDJB-MJHT",
        verificationUri: "https://github.com/login/device",
        expiresInMs: 15 * MINUTE,
        pollAfterMs: 2000,
      } satisfies ToolsGitHubAuthorizeStartResult;
    },
    "tools.github.authorize.poll": (params) => {
      if (!authorization || params.requestId !== authorization.requestId) {
        return { status: "expired" } satisfies ToolsGitHubAuthorizePollResult;
      }
      if (++authorization.polls < 3) {
        return { status: "pending", retryAfterMs: 2000 } satisfies ToolsGitHubAuthorizePollResult;
      }
      const agentId = /^agent:(.+)$/u.exec(authorization.scope)?.[1];
      const scope = agentId ? "agent" : "system";
      chosen.set(authorization.scope, connected(scope, "managed-oauth"));
      authorization = undefined;
      return {
        status: "success",
        githubStatus: status(agentId ?? "main", scope),
      } satisfies ToolsGitHubAuthorizePollResult;
    },
    "tools.github.authorize.cancel": () => {
      const cancelled = authorization !== undefined;
      authorization = undefined;
      return { cancelled };
    },
  };
}

export function toolAnswers(world: World): Answers {
  /** What the configuration allows this agent, as far as profiles, alsoAllow and deny say it. */
  async function policyOf(agentId: string): Promise<Policy> {
    const { config } = await world.ask("config.get");
    const root = isRecord(config) ? config : {};
    const shared = isRecord(root.tools) ? root.tools : {};
    const entries = isRecord(root.agents) && isRecord(root.agents.entries) ? root.agents.entries : {};
    const entry = entries[agentId];
    const own = isRecord(entry) && isRecord(entry.tools) ? entry.tools : {};
    const known = PROFILES.find(({ id }) => id === (own.profile ?? shared.profile))?.id;
    return {
      profile: known ?? "full",
      source: own.profile ? `agents.entries.${agentId}.tools.profile` : "tools.profile",
      allow: [...strings(shared.alsoAllow), ...strings(own.alsoAllow)],
      deny: [...strings(shared.deny), ...strings(own.deny)],
    };
  }

  return {
    "tools.catalog": (params) =>
      ({
        agentId: optionalText(params, "agentId") ?? "main",
        profiles: PROFILES,
        groups:
          params.includePlugins === false ? GROUPS.filter(({ source }) => source === "core") : GROUPS,
      }) satisfies ToolsCatalogResult,
    "tools.effective": async (params) => {
      const agentId = optionalText(params, "agentId") ?? "main";
      const { profile, source, allow, deny } = await policyOf(agentId);
      const status = (entry: Tool) =>
        deny.includes(entry.id)
          ? "deny"
          : entry.defaultProfiles.includes(profile) || allow.includes(entry.id)
            ? "available"
            : "profile";
      const effective = GROUPS.flatMap((group) => group.tools).filter(
        (entry) => status(entry) === "available",
      );
      const shown = (from: "core" | "plugin") =>
        effective
          .filter((entry) => entry.source === from)
          .map(({ id, label, description, pluginId, risk, tags }) => ({
            id,
            label,
            description,
            rawDescription: description,
            source: from,
            ...(pluginId ? { pluginId } : {}),
            ...(risk ? { risk } : {}),
            ...(tags ? { tags } : {}),
          }));
      const plugins = shown("plugin");
      return {
        agentId,
        profile,
        groups: [
          { id: "core", label: "Built-in tools", source: "core", tools: shown("core") },
          ...(plugins.length > 0
            ? [
                {
                  id: "plugin" as const,
                  label: "Plugins",
                  source: "plugin" as const,
                  tools: plugins,
                },
              ]
            : []),
          {
            id: "mcp",
            label: "MCP",
            source: "mcp",
            tools: ["resolve-library-id", "query-docs"].map((name) => ({
              id: `context7__${name}`,
              label: name,
              description: "Documentation of libraries",
              rawDescription: "Documentation of libraries",
              source: "mcp",
              pluginId: "bundle-mcp",
              mcpServer: "context7",
              mcpToolName: name,
            })),
          },
        ],
        toolAccess: {
          checked: "live-session",
          profiles: [{ profile, source, active: true }],
          tools: GROUPS.flatMap((group) => group.tools).map((entry) => {
            const state = status(entry);
            if (state === "available") {
              return { id: entry.id, status: "available", reasons: [] };
            }
            return {
              id: entry.id,
              status: "excluded",
              reasons: [
                state === "deny"
                  ? { kind: "deny", label: "Denied by the configuration" }
                  : { kind: "profile", label: "Not part of the profile", profile, source },
              ],
              ...(state === "deny"
                ? {}
                : { alsoAllowPath: `agents.entries.${agentId}.tools.alsoAllow` }),
            };
          }),
        },
      } satisfies ToolsEffectiveResult;
    },
    ...gitHubAnswers(),
  };
}
