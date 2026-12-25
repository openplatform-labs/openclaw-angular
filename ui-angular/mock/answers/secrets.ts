import type {
  SecretsStoreListResult,
  SecretsStoreMutationResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import { type Answers, DAY, HOUR, Refusal, strings, text, type World } from "./kit.ts";

type Entry = SecretsStoreListResult["entries"][number];

const OWNER = "profile-riley";
const SAVED = { ok: true, reloaded: true } satisfies SecretsStoreMutationResult;

/** The value of a secret is dropped at once: the gateway does not return it either. */
export function secretAnswers({ now }: World): Answers {
  const team = { scopeKind: "team", scopeId: "" } as const;
  const entries = new Map<string, Entry>();
  const add = (entry: Entry) => entries.set(entry.name, entry);
  add({
    ...team,
    name: "ANTHROPIC_API_KEY",
    kind: "secret",
    allowedHosts: ["api.anthropic.com"],
    createdAtMs: now - 40 * DAY,
    updatedAtMs: now - 12 * DAY,
    updatedBy: "Riley",
  });
  add({
    ...team,
    name: "BUILD_REGION",
    kind: "env",
    value: "eu-central-1",
    createdAtMs: now - 21 * DAY,
    updatedAtMs: now - 21 * DAY,
    updatedBy: "Mira",
  });
  add({
    ...team,
    name: "GITHUB_TOKEN",
    kind: "secret",
    allowedHosts: ["api.github.com", "uploads.github.com"],
    createdAtMs: now - 9 * DAY,
    updatedAtMs: now - 5 * HOUR,
    updatedBy: "Riley",
  });
  add({
    ...team,
    name: "PARTNER_WEBHOOK_SECRET",
    kind: "secret",
    createdAtMs: now - 2 * DAY,
    updatedAtMs: now - 2 * DAY,
  });
  const checkOwner = (expected: unknown) => {
    if (expected !== undefined && expected !== OWNER) {
      throw new Refusal("The secret store now belongs to another Gateway owner.");
    }
  };

  return {
    "secrets.store.list": () =>
      ({
        ownerId: OWNER,
        entries: [...entries.values()].toSorted((a, b) => a.name.localeCompare(b.name)),
      }) satisfies SecretsStoreListResult,
    "secrets.store.set": (params) => {
      checkOwner(params.expectedOwnerId);
      const name = text(params, "name");
      const previous = entries.get(name);
      const kind =
        params.inheritExistingKind === true && previous
          ? previous.kind
          : params.kind === "env"
            ? "env"
            : "secret";
      const shared = {
        ...team,
        name,
        createdAtMs: previous?.createdAtMs ?? Date.now(),
        updatedAtMs: Date.now(),
        updatedBy: "Riley",
      };
      if (kind === "env") {
        add({ ...shared, kind, value: typeof params.value === "string" ? params.value : "" });
      } else {
        const allowedHosts = Array.isArray(params.allowedHosts)
          ? strings(params.allowedHosts)
          : previous?.kind === "secret"
            ? previous.allowedHosts
            : undefined;
        add({ ...shared, kind, ...(allowedHosts?.length ? { allowedHosts } : {}) });
      }
      return { ...SAVED, kind } satisfies SecretsStoreMutationResult;
    },
    "secrets.store.delete": (params) => {
      checkOwner(params.expectedOwnerId);
      const name = text(params, "name");
      if (!entries.delete(name)) throw new Refusal(`secret "${name}" not found`);
      return SAVED;
    },
    "secrets.store.allowedHosts": (params) => {
      checkOwner(params.expectedOwnerId);
      const name = text(params, "name");
      const entry = entries.get(name);
      if (entry?.kind !== "secret") throw new Refusal(`secret "${name}" not found`);
      const { allowedHosts: _previous, ...rest } = entry;
      const allowedHosts = strings(params.allowedHosts);
      add({
        ...rest,
        updatedAtMs: Date.now(),
        ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
      });
      return { ...SAVED, kind: "secret" } satisfies SecretsStoreMutationResult;
    },
  };
}
