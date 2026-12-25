import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createAgentsPageState } from "./agents-page-state";
import { loadAgentsRouteData } from "./route";
import {
  createPageFixture,
  eventually,
  settle,
  type Handlers,
  type PageFixture,
} from "./testing/page-fixture";

const METHODS = [
  "agents.update",
  "agents.files.list",
  "agents.files.get",
  "agents.files.set",
  "agent.identity.get",
  "skills.status",
  "models.list",
  "tools.catalog",
  "tools.effective",
  "cron.list",
  "cron.status",
  "cron.run",
  "channels.status",
];
const skillReport = (workspaceDir: string) => ({
  workspaceDir,
  managedSkillsDir: "/skills",
  skills: [],
});
const cronJob = (id: string, agentId = "main") => ({
  id,
  agentId,
  name: id,
  enabled: true,
  createdAtMs: 0,
  updatedAtMs: 0,
  schedule: { kind: "cron", expr: "0 9 * * *" },
  sessionTarget: "main",
  wakeMode: "next-heartbeat",
  payload: { kind: "systemEvent", text: "ping" },
  state: {},
});

let fixture: PageFixture;

async function openAgents(
  panel: string,
  handlers: Handlers = {},
  options: { scopes?: string[]; methods?: string[] } = {},
) {
  const path = `/settings/agents/main/${panel}`;
  const methods = [...METHODS, ...(options.methods ?? [])];
  fixture = await createPageFixture({ path, handlers, ...options, methods });
  const page = fixture.open(() => createAgentsPageState(fixture.context));
  const go = async (next: string) => {
    fixture.visit(next);
    page.value.setRouteData(
      await loadAgentsRouteData(fixture.context, fixture.context.router.getState().location),
    );
  };
  await go(path);
  return { page: page.value, close: page.close, go };
}

const reconnect = () => {
  fixture.publish({ phase: "reconnecting" });
  fixture.publish({ phase: "connected" });
};

afterEach(() => {
  fixture.dispose();
  vi.restoreAllMocks();
});

describe("reading the open panel", () => {
  it("drops a skill read issued before a reconnect", async () => {
    const stale = createDeferred<unknown>();
    let reads = 0;
    const { page } = await openAgents("skills", {
      "skills.status": () => (++reads === 1 ? stale.promise : skillReport("/current")),
    });
    await eventually(() => expect(reads).toBe(1));
    page.read().agentSkills.onRefresh();
    expect(reads).toBe(1);
    reconnect();
    await eventually(() =>
      expect(page.read().readData().agentSkillsReport?.workspaceDir).toBe("/current"),
    );
    stale.resolve(skillReport("/retired"));
    await settle();
    expect(page.read().readData().agentSkillsReport?.workspaceDir).toBe("/current");
    expect(reads).toBe(2);
  });

  it("opens AGENTS.md with the file list", async () => {
    const file = { name: "AGENTS.md", path: "/w/AGENTS.md", missing: false };
    const { page } = await openAgents("files", {
      "agents.files.list": () => ({ agentId: "main", workspace: "/w", files: [file] }),
      "agents.files.get": () => ({ agentId: "main", file: { ...file, content: "# Rules" } }),
    });
    await eventually(() =>
      expect(page.read().readData().agentFileEditors["AGENTS.md"]?.content).toBe("# Rules"),
    );
    expect(page.read().readData().agentFileActive).toBe("AGENTS.md");
    expect(fixture.calls("agents.files.get")).toEqual([{ agentId: "main", name: "AGENTS.md" }]);
  });

  it("reads the model choices of each agent once", async () => {
    const { page } = await openAgents("overview", {
      "models.list": (params) => {
        const { agentId } = params as { agentId: string };
        return { models: [{ id: `${agentId}-model`, name: agentId, provider: "openai" }] };
      },
    });
    const models = () => page.read().overview.modelCatalog.map((model: { id: string }) => model.id);
    await eventually(() => expect(models()).toEqual(["main-model"]));
    fixture.select("writer");
    await eventually(() => expect(models()).toEqual(["writer-model"]));
    fixture.select("main");
    await eventually(() => expect(models()).toEqual(["main-model"]));
    expect(fixture.calls("models.list")).toHaveLength(2);
  });

  it("reads only the cron jobs of the selected agent", async () => {
    const { page } = await openAgents("cron", {
      "cron.status": () => ({ enabled: true, jobs: 9, nextWakeAtMs: 1 }),
      "cron.list": (params) => {
        const { agentId } = params as { agentId: string };
        return {
          jobs: [cronJob(`${agentId}-job`, agentId)],
          snapshotRevision: "r",
          total: 1,
          offset: 0,
          limit: 200,
          hasMore: false,
          nextOffset: null,
        };
      },
    });
    const jobs = () =>
      page
        .read()
        .readData()
        .cron.cronJobs.map((job) => job.id);
    await eventually(() => expect(jobs()).toEqual(["main-job"]));
    fixture.select("writer");
    await eventually(() => expect(jobs()).toEqual(["writer-job"]));
  });

  it("reads no cron jobs without read access", async () => {
    await openAgents("cron", {}, { scopes: [] });
    await settle();
    expect(fixture.calls("cron.list")).toHaveLength(0);
    expect(fixture.calls("cron.status")).toHaveLength(0);
  });

  it("keeps the built-in tools after a failed catalog read and retries it", async () => {
    let fail = true;
    const { page } = await openAgents("tools", {
      "tools.catalog": () => {
        if (fail) {
          throw new Error("unavailable");
        }
        return { agentId: "main", profiles: [], groups: [] };
      },
      "tools.effective": () => ({ profile: "full", groups: [] }),
    });
    await eventually(() => expect(fixture.calls("tools.catalog")).toHaveLength(1));
    await settle();
    fail = false;
    page.read().tools.onRetryCatalog();
    await eventually(() => expect(fixture.calls("tools.catalog")).toHaveLength(2));
    expect(fixture.calls("tools.catalog")[0]).toEqual({ agentId: "main", includePlugins: true });
  });

  it("shows the catalog of the selected agent, not one that arrives late", async () => {
    const late = createDeferred<unknown>();
    const { page } = await openAgents("tools", {
      "tools.catalog": (params) =>
        Object(params).agentId === "main"
          ? late.promise
          : { agentId: "writer", profiles: [], groups: [] },
      "tools.effective": () => ({ profile: "full", groups: [] }),
    });
    await eventually(() => expect(fixture.calls("tools.catalog")).toHaveLength(1));
    fixture.select("writer");
    await eventually(() => expect(page.read().tools.catalog.result?.agentId).toBe("writer"));
    late.resolve({ agentId: "main", profiles: [], groups: [] });
    await settle();
    expect(page.read().tools.catalog).toMatchObject({ agentId: "writer", pending: false });
    expect(page.read().tools.catalog.result?.agentId).toBe("writer");
  });
});

describe("tools of the current session", () => {
  const handlers: Handlers = {
    "tools.catalog": () => ({ agentId: "main", profiles: [], groups: [] }),
    "tools.effective": () => ({ profile: "full", groups: [] }),
  };
  const reads = () => fixture.calls("tools.effective").length;

  it("reads them only on the tools panel and keeps them between visits", async () => {
    const { page, go } = await openAgents("files", handlers);
    await settle();
    expect(reads()).toBe(0);
    await go("/settings/agents/main/tools");
    await eventually(() => expect(reads()).toBe(1));
    await settle();
    await go("/settings/agents/main/files");
    await go("/settings/agents/main/tools");
    await settle();
    expect(reads()).toBe(1);
    expect(page.read().tools.runtimeSessionMatchesSelectedAgent).toBe(true);
  });

  it("reads them again only for changes that concern the session", async () => {
    await openAgents("tools", handlers);
    await eventually(() => expect(reads()).toBe(1));
    await settle();
    fixture.publishEvent("sessions.changed", {
      sessionKey: "agent:main:other",
      agentId: "main",
      reason: "patch",
    });
    await settle();
    expect(reads()).toBe(1);
    fixture.publishEvent("sessions.changed", {
      sessionKey: "agent:main:main",
      agentId: "main",
      reason: "patch",
    });
    await eventually(() => expect(reads()).toBe(2));
  });

  it("does not read them for an agent the session does not belong to", async () => {
    const { page } = await openAgents("tools", handlers);
    await eventually(() => expect(reads()).toBe(1));
    fixture.select("writer");
    await settle();
    expect(page.read().tools.runtimeSessionMatchesSelectedAgent).toBe(false);
    expect(reads()).toBe(1);
  });
});

describe("selection", () => {
  it("adopts the agent the address names", async () => {
    const { page, go } = await openAgents("overview");
    await go("/settings/agents/writer/files");
    expect(page.read().selectedAgentId).toBe("writer");
    expect(page.read().readData().agentsPanel).toBe("files");
    expect(fixture.context.settingsAgentSelection.state.selectedId).toBe("writer");
  });

  it("names an unknown agent instead of showing another one", async () => {
    const { page, go } = await openAgents("overview");
    await go("/settings/agents/gone");
    expect(page.read().selectedAgentId).toBeNull();
    expect(page.read().unavailableAgentId).toBe("gone");
  });

  it("moves the address when another agent is chosen", async () => {
    const { page } = await openAgents("files", {
      "agents.files.list": (params) => ({ ...Object(params), workspace: "/w", files: [] }),
    });
    fixture.navigate.mockClear();
    fixture.select("writer");
    expect(page.read().selectedAgentId).toBe("writer");
    expect([...fixture.navigate.mock.calls, ...fixture.replace.mock.calls].at(-1)).toEqual([
      "agents",
      expect.objectContaining({ pathname: "/settings/agents/writer/files" }),
    ]);
  });
});

describe("identity edits", () => {
  it("saves the latest name once after typing stops", async () => {
    const { page } = await openAgents("overview", { "agents.update": () => ({ ok: true }) });
    await settle();
    page.read().overview.onIdentityFieldChange("name", "Al");
    page.read().overview.onIdentityFieldChange("name", "Alice");
    expect(page.read().readData().identityDraft.name).toBe("Alice");
    expect(fixture.calls("agents.update")).toHaveLength(0);
    await vi.waitFor(() => expect(fixture.calls("agents.update")).toHaveLength(1), 4000);
    expect(fixture.calls("agents.update")[0]).toMatchObject({ agentId: "main", name: "Alice" });
    await eventually(() => expect(page.read().readData().identityDraft.name).toBeNull());
  });

  it("keeps the draft when saving fails", async () => {
    const { page } = await openAgents("overview", {
      "agents.update": () => Promise.reject(new Error("rejected")),
    });
    await settle();
    page.read().overview.onIdentityFieldChange("name", "Alice");
    page.read().overview.onIdentitySave();
    await eventually(() => expect(fixture.calls("agents.update")).toHaveLength(1));
    await settle();
    expect(page.read().readData().identityDraft.name).toBe("Alice");
    expect(page.read().readData().identityOutcome).not.toBeNull();
  });

  it("ignores edits without the administrator role", async () => {
    const { page } = await openAgents("overview", {}, { scopes: ["operator.read"] });
    page.read().overview.onIdentityFieldChange("name", "Alice");
    expect(page.read().access.canUpdateIdentity).toBe(false);
    expect(page.read().readData().identityDraft.name).toBeNull();
  });

  it("generates a picture only with permission and for the agent it was asked for", async () => {
    const picture = { name: "Gardener", description: "", svg: "<svg/>" };
    const drawing = createDeferred<unknown>();
    const { page } = await openAgents(
      "overview",
      { "agents.avatar.generate": () => drawing.promise },
      { methods: ["agents.avatar.generate"] },
    );
    await settle();
    const generating = page.read().overview.onIdentityAvatarGenerate("A gardener");
    const outcome = generating.then(
      () => "used",
      () => "refused",
    );
    fixture.select("writer");
    drawing.resolve(picture);
    expect(await outcome).toBe("refused");
    fixture.publish({ hello: gatewayHelloForMethods(METHODS) });
    await settle();
    await expect(page.read().overview.onIdentityAvatarGenerate("A gardener")).rejects.toThrow();
    expect(fixture.calls("agents.avatar.generate")).toEqual([
      { agentId: "main", prompt: "A gardener" },
    ]);
  });
});

it("does not change the default agent after a reconnect while config was loading", async () => {
  const { page } = await openAgents("overview");
  await settle();
  const loading = createDeferred();
  vi.spyOn(fixture.runtimeConfig, "ensureLoaded").mockReturnValue(loading.promise);
  const stage = vi.spyOn(fixture.runtimeConfig, "stageDefaultAgent");
  const change = page.read().onSetDefault("writer");
  reconnect();
  loading.resolve();
  await change;
  expect(stage).not.toHaveBeenCalled();
});

it("reads the agent list and config again on Refresh", async () => {
  const { page } = await openAgents("overview");
  await settle();
  const before = fixture.calls("agents.list").length;
  const refresh = vi.spyOn(fixture.runtimeConfig, "refresh");
  page.read().onRefresh();
  await eventually(() => expect(fixture.calls("agents.list")).toHaveLength(before + 1));
  expect(refresh).toHaveBeenCalledWith({ background: true });
});

it("publishes nothing after the page closed", async () => {
  const { page, close } = await openAgents("overview");
  await settle();
  close();
  const calls = fixture.request.mock.calls.length;
  reconnect();
  await settle();
  expect(
    fixture.request.mock.calls.slice(calls).filter(([method]) => method === "models.list"),
  ).toHaveLength(0);
  expect(page.read().selectedAgentId).toBe("main");
});
