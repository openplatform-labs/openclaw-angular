import { type Answers, isRecord, type Json, optionalText, Refusal, text, type World } from "./kit.ts";

/** A merge patch, as config.patch applies it: null removes a key, lists are replaced. */
export function mergePatch(base: unknown, patch: unknown): unknown {
  if (!isRecord(patch)) return structuredClone(patch);
  const result: Json = isRecord(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = mergePatch(result[key], value);
  }
  return result;
}

/** Writes through config.set of the original mock, so that config.get shows the change. */
export async function patchConfig(world: World, patch: Json, baseHash?: string): Promise<Json> {
  const { config, hash, path } = await world.ask("config.get");
  if (baseHash !== undefined && baseHash !== hash) {
    throw new Refusal("config changed since last load; re-run config.get and retry");
  }
  const next = mergePatch(config, patch);
  if (JSON.stringify(next) === JSON.stringify(config)) {
    return { ok: true, noop: true, path, hash, config };
  }
  const written = await world.ask("config.set", {
    raw: `${JSON.stringify(next, null, 2)}\n`,
    baseHash: hash,
  });
  return { ...written, restart: null, sentinel: { persisted: false, payload: null } };
}

export const configAnswers = (world: World): Answers => ({
  "config.patch": (params) => {
    let patch: unknown;
    try {
      patch = JSON.parse(text(params, "raw"));
    } catch {
      throw new Refusal("config.patch raw must be valid JSON5");
    }
    if (!isRecord(patch)) throw new Refusal("config.patch raw must be an object");
    return patchConfig(world, patch, optionalText(params, "baseHash"));
  },
  "config.openFile": async () => ({
    ok: false,
    path: (await world.ask("config.get")).path,
    error: "Cannot open file in headless environment.",
  }),
});

const OPERATOR_SCOPES = [
  "operator.read",
  "operator.write",
  "operator.sessions.read",
  "operator.sessions.write",
  "operator.questions",
  "operator.approvals",
];

/** What the prepared configuration lacks: the agents of agents.list, roles, and an add-on. */
const SEED: Json = {
  agents: {
    defaults: {
      model: { primary: "openai/gpt-5", fallbacks: ["anthropic/claude-sonnet-4-6"] },
    },
    entries: { main: {}, forge: {}, scout: {}, bloom: {} },
  },
  gateway: {
    roles: {
      default: "viewer",
      definitions: {
        administrator: {
          sessions: { others: "write" },
          agents: "*",
          scopes: ["operator.admin"],
        },
        operator: { sessions: { others: "write" }, agents: "*", scopes: OPERATOR_SCOPES },
        viewer: {
          sessions: { others: "view" },
          agents: "*",
          scopes: ["operator.sessions.read"],
        },
        guest: {
          sessions: {
            others: "invited",
            maxInvitedAccess: "send",
            invitedPermission: "guarded",
          },
          agents: ["main"],
          scopes: ["operator.sessions.read", "operator.sessions.write"],
          sandbox: "required",
        },
      },
      assignments: { byGithubLogin: { "mira-example": "operator" } },
    },
  },
  plugins: { entries: { "memory-wiki": { enabled: true } } },
  cloudWorkers: {
    profiles: {
      aws: {
        provider: "crabbox",
        settings: { provider: "aws", class: "standard", ttl: "8h", idleTimeout: "45m" },
      },
    },
    projectProfiles: { "github.com/openclaw/openclaw": "aws" },
  },
};

/** Adds the seed to the prepared configuration. What the original mock sets stays. */
export function seedConfig(prepared: Json): void {
  const answer = prepared["config.get"];
  if (!isRecord(answer) || typeof answer.raw !== "string") return;
  const config = mergePatch(SEED, answer.config);
  prepared["config.get"] = { ...answer, config, raw: `${JSON.stringify(config, null, 2)}\n` };
}
