import type {
  AgentsCreateResult,
  AgentsDeleteResult,
  AgentsFilesGetResult,
  AgentsFilesListResult,
  AgentsFilesSetResult,
  AgentsListResult,
  AgentsUpdateResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import { patchConfig } from "./config.ts";
import {
  type Answers,
  DAY,
  digest,
  HOUR,
  isRecord,
  type Json,
  MINUTE,
  optionalText,
  Refusal,
  text,
  type World,
} from "./kit.ts";

type Agent = AgentsListResult["agents"][number];
type StoredFile = { content: string; updatedAtMs: number };

/** The original mock writes "" for no emoji and no picture. The protocol leaves them out. */
const withoutEmpty = (identity: Agent["identity"]): Agent["identity"] =>
  Object.fromEntries(Object.entries(identity ?? {}).filter(([, value]) => value !== ""));

const RUNTIME: Agent["agentRuntime"] = { id: "openclaw", source: "implicit" };
const THINKING = ["off", "minimal", "low", "medium", "high"];
const BYTES = new TextEncoder();

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "agent";

function bootstrapFiles(agent: Agent, now: number): Map<string, StoredFile> {
  const name = agent.name ?? agent.id;
  const theme = agent.identity?.theme ?? "Personal assistant";
  const file = (content: string, age: number): StoredFile => ({ content, updatedAtMs: now - age });
  return new Map([
    [
      "AGENTS.md",
      file(
        `# AGENTS.md\n\nHow ${name} works in this workspace.\n\n- Read SOUL.md and USER.md at the start of a session.\n- Write decisions to MEMORY.md. A thought that is not written down is gone.\n- Ask before anything leaves the machine: email, posts, payments.\n- Prefer \`trash\` to \`rm\`.\n`,
        2 * HOUR,
      ),
    ],
    [
      "SOUL.md",
      file(
        `# SOUL.md\n\n${theme}.\n\n- Be useful before being polite.\n- Have an opinion, and say how sure you are.\n- Try to find the answer first, then ask.\n`,
        9 * DAY,
      ),
    ],
    [
      "IDENTITY.md",
      file(
        `# IDENTITY.md\n\n- **Name:** ${name}\n- **Vibe:** ${theme}\n- **Emoji:** ${agent.identity?.emoji ?? ""}\n`,
        9 * DAY,
      ),
    ],
    [
      "USER.md",
      file(
        "# USER.md\n\n- **Name:** Riley\n- **Timezone:** Europe/Berlin\n- Prefers short updates, with the decision first.\n",
        5 * DAY,
      ),
    ],
    [
      "TOOLS.md",
      file(
        "# TOOLS.md\n\n- `mac-studio` runs the long builds.\n- The staging site needs the VPN.\n",
        3 * DAY,
      ),
    ],
    [
      "MEMORY.md",
      file(
        "# MEMORY.md\n\n- 2026-12-18: The release train leaves on Thursdays.\n- 2026-12-21: Riley wants the changelog grouped by area.\n",
        26 * HOUR,
      ),
    ],
  ]);
}

/** Files that the gateway lists even when they do not exist. */
const OPTIONAL_FILES = ["HEARTBEAT.md", "BOOTSTRAP.md"];

const AVATAR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#0f62fe"/><circle cx="32" cy="27" r="12" fill="#fff"/><path d="M12 56a20 16 0 0 1 40 0z" fill="#fff"/><circle cx="28" cy="26" r="2" fill="#161616"/><circle cx="36" cy="26" r="2" fill="#161616"/></svg>`;

export function agentAnswers(world: World): Answers {
  const { now, prepared } = world;
  // SAFETY: the original mock types this answer the same way.
  const base = prepared["agents.list"] as AgentsListResult;
  const agents: Agent[] = base.agents.map((agent, index) => ({
    ...agent,
    identity: withoutEmpty(agent.identity),
    description: agent.identity?.theme,
    workspace: agent.id === "main" ? "/mock/workspace" : `/mock/workspace-${agent.id}`,
    workspaceGit: agent.id === "main",
    createdVia: "operator",
    createdAt: now - (90 - index * 20) * DAY,
    agentRuntime: RUNTIME,
    thinkingLevels: THINKING.map((id) => ({ id, label: id })),
    thinkingDefault: "medium",
    recommendedPrompts:
      agent.id === "main"
        ? ["What needs my attention today?", "Plan the next release with me."]
        : undefined,
  }));
  const files = new Map<string, Map<string, StoredFile>>();
  const removed = new Set<string>();

  const find = (id: string): Agent => {
    const agent = agents.find((entry) => entry.id === id);
    if (!agent) throw new Refusal(`agent "${id}" not found`);
    return agent;
  };
  const filesOf = (agent: Agent): Map<string, StoredFile> => {
    let stored = files.get(agent.id);
    if (!stored) {
      stored = bootstrapFiles(agent, now);
      files.set(agent.id, stored);
    }
    return stored;
  };
  /** The composer rail of the original mock reads two more files of the workspace. */
  const preparedFile = (agentId: string, name: string): StoredFile | undefined => {
    const answer = prepared["agents.files.get"];
    const cases = isRecord(answer) && Array.isArray(answer.cases) ? answer.cases : [];
    for (const { match, response } of cases) {
      if (match.agentId === agentId && match.name === name) {
        return { content: response.file.content, updatedAtMs: response.file.updatedAtMs };
      }
    }
    return undefined;
  };
  /** Prepared agent ids that the list does not name, such as "alpha", have the files of main. */
  const holder = (agentId: string): Agent => {
    const known = agents.find((entry) => entry.id === agentId);
    if (known || removed.has(agentId)) return find(agentId);
    return { ...find(base.defaultId), id: agentId };
  };
  const describe = (agent: Agent, name: string, withContent: boolean) => {
    const path = `${agent.workspace}/${name}`;
    const file = filesOf(agent).get(name) ?? preparedFile(agent.id, name);
    if (!file) return { name, path, missing: true, expectedAbsent: OPTIONAL_FILES.includes(name) };
    return {
      name,
      path,
      missing: false,
      size: BYTES.encode(file.content).length,
      updatedAtMs: file.updatedAtMs,
      hash: digest(file.content),
      ...(withContent ? { content: file.content } : {}),
    };
  };

  async function configured(): Promise<Json> {
    const { config } = await world.ask("config.get");
    return isRecord(config) && isRecord(config.agents) ? config.agents : {};
  }
  const primaryModel = (value: unknown): string | undefined =>
    typeof value === "string"
      ? value
      : isRecord(value) && typeof value.primary === "string"
        ? value.primary
        : undefined;
  async function list(): Promise<AgentsListResult> {
    const { entries, defaults } = await configured();
    const inherited = isRecord(defaults) ? primaryModel(defaults.model) : undefined;
    return {
      ...base,
      agents: agents.map((agent) => {
        const entry = isRecord(entries) ? entries[agent.id] : undefined;
        const primary = (isRecord(entry) ? primaryModel(entry.model) : undefined) ?? inherited;
        return primary ? { ...agent, model: { ...agent.model, primary } } : agent;
      }),
    };
  }
  /** The original mock reads its own list for sessions and models. */
  const publish = () => world.set("agents.list", { ...base, agents });

  return {
    // Only a client that asks learns where sessions may run. Without it none can be started.
    "agents.list": async (params) => ({
      ...(params.includeSessionPlacement === true ? { sessionPlacement: {} } : {}),
      ...(await list()),
    }),
    "agent.identity.get": (params) => {
      const agent = agents.find((entry) => entry.id === (params.agentId ?? base.defaultId));
      const avatar = agent?.identity?.avatar ?? "";
      return {
        agentId: agent?.id ?? base.defaultId,
        name: agent?.name ?? "Molty",
        theme: agent?.identity?.theme,
        emoji: agent?.identity?.emoji,
        avatar,
        avatarStatus: avatar.startsWith("data:") ? "data" : "none",
      };
    },
    "agents.create": async (params) => {
      const name = text(params, "name").trim();
      const agentId = slug(optionalText(params, "agentId") ?? name);
      if (agents.some((agent) => agent.id === agentId)) {
        throw new Refusal(`agent "${agentId}" already exists`);
      }
      const workspace = optionalText(params, "workspace") ?? `/mock/workspace-${agentId}`;
      const model = optionalText(params, "model");
      agents.push({
        id: agentId,
        name,
        identity: withoutEmpty({
          name,
          theme: "New agent",
          emoji: optionalText(params, "emoji"),
          avatar: optionalText(params, "avatar"),
        }),
        workspace,
        workspaceGit: false,
        createdVia: "operator",
        createdAt: Date.now(),
        model: { primary: model ?? "example/model-small" },
        agentRuntime: RUNTIME,
        thinkingLevels: THINKING.map((id) => ({ id, label: id })),
        thinkingDefault: "medium",
      });
      removed.delete(agentId);
      publish();
      await patchConfig(world, {
        agents: { entries: { [agentId]: { name, workspace, ...(model ? { model } : {}) } } },
      });
      return {
        ok: true,
        agentId,
        name,
        workspace,
        agentDir: `~/.openclaw/agents/${agentId}/agent`,
        ...(model ? { model } : {}),
        ...(params.onboarding === true
          ? { onboarding: { sessionKey: `agent:${agentId}:main`, status: "completed" } }
          : {}),
      } satisfies AgentsCreateResult;
    },
    "agents.update": async (params) => {
      const agent = find(text(params, "agentId"));
      const name = optionalText(params, "name");
      const workspace = optionalText(params, "workspace");
      const entry: Json = {};
      if (name) entry.name = agent.name = name;
      if (workspace) entry.workspace = agent.workspace = workspace;
      if (params.model !== undefined) entry.model = params.model;
      agent.identity = {
        ...agent.identity,
        ...(name ? { name } : {}),
        ...(typeof params.emoji === "string" ? { emoji: params.emoji || undefined } : {}),
        ...(typeof params.avatar === "string" ? { avatar: params.avatar || undefined } : {}),
      };
      publish();
      if (Object.keys(entry).length > 0) {
        await patchConfig(world, { agents: { entries: { [agent.id]: entry } } });
      }
      return { ok: true, agentId: agent.id } satisfies AgentsUpdateResult;
    },
    "agents.delete": async (params) => {
      const agent = find(text(params, "agentId"));
      if (agent.id === base.defaultId) throw new Refusal(`"${agent.id}" cannot be deleted`);
      agents.splice(agents.indexOf(agent), 1);
      files.delete(agent.id);
      removed.add(agent.id);
      publish();
      await patchConfig(world, { agents: { entries: { [agent.id]: null } } });
      return {
        ok: true,
        agentId: agent.id,
        removedBindings: 0,
        ...(params.deleteFiles === false
          ? {}
          : { removed: [{ path: agent.workspace ?? "", method: "trash" }] }),
      } satisfies AgentsDeleteResult;
    },
    "agents.avatar.generate": (params) => {
      const agent = find(text(params, "agentId"));
      return {
        name: agent.name ?? agent.id,
        description: `A friendly portrait: ${text(params, "prompt").slice(0, 200)}`,
        svg: AVATAR,
      };
    },
    "agents.files.list": (params) => {
      const agent = holder(text(params, "agentId"));
      const extra = ["plan.md", "notes/context.md"].filter((name) => preparedFile(agent.id, name));
      return {
        agentId: agent.id,
        workspace: agent.workspace ?? "",
        files: [...new Set([...filesOf(agent).keys(), ...extra, ...OPTIONAL_FILES])].map((name) =>
          describe(agent, name, false),
        ),
      } satisfies AgentsFilesListResult;
    },
    "agents.files.get": (params) => {
      const agent = holder(text(params, "agentId"));
      return {
        agentId: agent.id,
        workspace: agent.workspace ?? "",
        file: describe(agent, text(params, "name"), true),
      } satisfies AgentsFilesGetResult;
    },
    "agents.files.set": (params, emit) => {
      const agent = holder(text(params, "agentId"));
      const name = text(params, "name");
      const current = filesOf(agent).get(name) ?? preparedFile(agent.id, name);
      const currentHash = current && digest(current.content);
      const expected = params.expectedHash;
      if (
        (params.expectedMissing === true && current) ||
        (typeof expected === "string" && expected.toLowerCase() !== currentHash)
      ) {
        throw new Refusal(`agent file "${name}" changed since it was read`, "INVALID_REQUEST", {
          type: "agent_file_conflict",
          name,
          ...(currentHash ? { currentHash } : {}),
        });
      }
      const content = typeof params.content === "string" ? params.content : "";
      filesOf(agent).set(name, { content, updatedAtMs: Date.now() });
      if (name === "IDENTITY.md") emit("agent.identity.changed", { agentId: agent.id });
      return {
        ok: true,
        agentId: agent.id,
        workspace: agent.workspace ?? "",
        file: describe(agent, name, true),
      } satisfies AgentsFilesSetResult;
    },
    "agents.workspace.list": (params) => {
      const agent = holder(text(params, "agentId"));
      const path = optionalText(params, "path")?.replace(/^\/+|\/+$/gu, "") ?? "";
      const tree = workspaceTree(filesOf(agent), now);
      const prefix = path && `${path}/`;
      const entries = new Map<string, Json>();
      for (const [file, { content, updatedAtMs }] of tree) {
        if (!file.startsWith(prefix)) continue;
        const [name = "", ...rest] = file.slice(prefix.length).split("/");
        entries.set(name, {
          path: prefix + name,
          name,
          kind: rest.length > 0 ? "directory" : "file",
          updatedAtMs,
          ...(rest.length > 0 ? {} : { size: BYTES.encode(content).length }),
        });
      }
      return {
        agentId: agent.id,
        path,
        ...(path ? { parentPath: path.split("/").slice(0, -1).join("/") } : {}),
        entries: [...entries.values()].toSorted((a, b) =>
          `${a.kind}${a.name}`.localeCompare(`${b.kind}${b.name}`),
        ),
        totalEntries: entries.size,
        offset: 0,
      };
    },
    "agents.workspace.get": (params) => {
      const agent = holder(text(params, "agentId"));
      const path = text(params, "path");
      const file = workspaceTree(filesOf(agent), now).get(path);
      if (!file) throw new Refusal(`workspace file "${path}" not found`);
      return {
        agentId: agent.id,
        file: {
          path,
          name: path.split("/").at(-1),
          size: BYTES.encode(file.content).length,
          updatedAtMs: file.updatedAtMs,
          mimeType: path.endsWith(".md") ? "text/markdown" : "text/plain",
          encoding: "utf8",
          content: file.content,
        },
      };
    },
  };
}

const workspaceTree = (files: Map<string, StoredFile>, now: number): Map<string, StoredFile> =>
  new Map([
    ...files,
    [
      "docs/release-checklist.md",
      {
        content: "# Release checklist\n\n1. Freeze the branch.\n2. Read the changelog.\n3. Tag.\n",
        updatedAtMs: now - 6 * HOUR,
      },
    ],
    [
      "memory/2026-12-24.md",
      { content: "# 2026-12-24\n\n- Moved the backup to 03:00.\n", updatedAtMs: now - 40 * MINUTE },
    ],
    [
      "scripts/build.sh",
      { content: "#!/bin/sh\nset -e\npnpm build\n", updatedAtMs: now - 3 * DAY },
    ],
  ]);
