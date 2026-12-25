import type { GatewaySessionRow } from "@ui/api/types.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import {
  isViewerUnread,
  sessionAge,
  sessionCreator,
  sessionFacts,
  sessionHref,
  sessionRowAgentId,
  sessionRowState,
  sessionTitle,
  subagentDuration,
  subagentModel,
} from "./session-row-model";

registerSessionOrganizationEnglish();

const row = (key: string, extra: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key,
  kind: "direct",
  updatedAt: 1,
  ...extra,
});
const texts = (value: GatewaySessionRow) => sessionFacts(value).map(({ text }) => text);
const profile = (id: string) => ({ type: "profile" as const, id });
const person = (id: string) => ({ type: "human" as const, id, identity: profile(id) });

describe("the facts of a row", () => {
  it("shows only what is known", () => {
    const research = row("agent:main:research", {
      category: "Research",
      worktree: { id: "wt", branch: "research/nav-labels", repoRoot: "~/Code/openclaw" },
    });
    expect(texts(research)).toEqual(["Research", "research/nav-labels"]);
    expect(sessionFacts(research).map(({ mono }) => mono ?? false)).toEqual([false, true]);
    expect(texts(row("agent:main:cron:digest"))).toEqual(["via automation"]);
    expect(texts(row("agent:main:made", { createdVia: "cron" }))).toEqual(["via automation"]);
    expect(
      texts(row("agent:main:whatsapp:group:family", { kind: "group", channel: "whatsapp" })),
    ).toEqual(["via WhatsApp"]);
    expect(texts(row("agent:main:idle"))).toEqual([]);
  });

  it("names the computer without its long id", () => {
    const [host] = sessionFacts(row("agent:main:far", { execNode: "studio" }));
    expect(host).toMatchObject({ key: "host", text: "studio", icon: "server" });
  });

  it("uses the label as the title and the agent of the key", () => {
    expect(sessionTitle(row("agent:main:a", { label: "Research notes" }))).toBe("Research notes");
    expect(sessionRowAgentId(row("agent:research:two"), "main")).toBe("research");
    expect(sessionRowAgentId(row("legacy", { agentId: "ops" }), "main")).toBe("ops");
    expect(sessionRowAgentId(row("legacy"), "main")).toBe("main");
  });

  it("names a person only when that person is known", () => {
    const ada = { type: "human" as const, id: "profile-ada", label: "Ada Lovelace" };
    expect(sessionCreator(row("a", { createdActor: ada }))).toEqual(ada);
    expect(
      sessionCreator(row("b", { createdActor: { type: "agent", id: "main", label: "Molty" } })),
    ).toBeNull();
    expect(
      sessionCreator(row("c", { createdActor: { type: "human", label: "Guest" } })),
    ).toBeNull();
    expect(sessionCreator(row("d", { owner: { actor: ada } }))).toEqual(ada);
  });
});

describe("the state of a row", () => {
  it("is one of running, failed, unread and idle, and queued only on request", () => {
    const state = (extra: Partial<GatewaySessionRow>, unread = false, queued = false) =>
      sessionRowState(row("a", extra), unread, queued);
    expect(state({ status: "running", hasActiveRun: true }, true)).toBe("running");
    expect(state({ status: "queued" })).toBe("running");
    expect(state({ status: "queued" }, false, true)).toBe("queued");
    expect(state({ status: "failed" }, true)).toBe("failed");
    expect(state({ status: "timeout" })).toBe("failed");
    expect(state({}, true)).toBe("unread");
    expect(state({})).toBe("idle");
  });

  it("is unread only for the people of the session", () => {
    const rows = {
      created: row("created", { createdActor: person("ada"), owner: { actor: person("sam") } }),
      assigned: row("assigned", { owner: { actor: person("ada") } }),
      joined: row("joined", {
        participants: [{ identity: profile("sam") }],
        expandedParticipants: [{ identity: profile("sam") }, { identity: profile("ada") }],
      }),
      unrelated: row("unrelated", {
        createdActor: person("sam"),
        participants: [{ identity: { type: "agent", id: "ada" } }],
      }),
    };
    const unread = (viewer: string | null) =>
      Object.entries(rows)
        .filter(([, value]) => isViewerUnread({ ...value, unread: true }, viewer))
        .map(([key]) => key);
    expect(unread("ada")).toEqual(["created", "assigned", "joined"]);
    expect(unread("sam")).toEqual(["created", "joined", "unrelated"]);
    expect(unread(null)).toEqual([]);
    expect(isViewerUnread(rows.created, "ada")).toBe(false);
  });

  it("tells how long a subagent worked, else when it last did", () => {
    const now = Date.now();
    expect(subagentDuration(row("a", { runtimeMs: 65_000 }))).toBe("1m 5s");
    expect(subagentDuration(row("a", { updatedAt: now - 2 * 3_600_000 }))).toBe("2h");
    expect(sessionAge(row("a", { updatedAt: null }))).toBe("");
    expect(subagentModel(row("a", { model: "gpt-5.5" }))).toBe("gpt-5.5");
    expect(subagentModel(row("a", { model: "x", modelDisplayName: "GPT-5.5" }))).toBe("GPT-5.5");
  });
});

it("links to the face that the session was last open with, and the global session to nothing", () => {
  const place = { agentId: "main", basePath: "/ui", mainKey: "main" };
  const key = "agent:main:dashboard:12345678-90ab-cdef-1234-567890abcdef";
  expect(sessionHref(row(key, { boardFace: "dashboard" }), place)).toBe(
    "/ui/dashboard/main/1234567890abcdef1234567890abcdef",
  );
  expect(sessionHref(row("global", { kind: "global" }), place)).toBeUndefined();
});
