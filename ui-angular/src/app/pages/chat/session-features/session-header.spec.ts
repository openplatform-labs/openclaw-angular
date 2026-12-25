import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { buildCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPaneDouble, presenceOf, SELF, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const CATALOG_KEY = buildCatalogSessionKey(
  { catalogId: "claude", hostId: "local", threadId: "thread" },
  "main",
);

async function start(init: PaneDoubleInit = {}) {
  const pane = createPaneDouble({ snapshot: { selfUser: SELF }, ...init });
  await pane.listSessions();
  return pane;
}
const branches = [
  { leafEntryId: "one", headline: "First answer", messageCount: 1, active: true },
  { leafEntryId: "two", headline: "Second answer", messageCount: 1, active: false },
];

describe("the header", () => {
  it("names the session, its people and what the user can open", async () => {
    const pane = await start({
      rows: [sessionRow({ label: "Garden", color: "green", sharingRole: "owner" })],
      presence: presenceOf(["other"]),
    });
    TestBed.tick();
    const header = pane.features.header();
    expect(header).toMatchObject({
      title: "Garden",
      titlePending: undefined,
      catalog: false,
      incognito: false,
      sessionColor: "green",
      workspaceRoot: "/work/main",
      actionsDisabled: false,
      gatewayStatus: { kind: null },
    });
    expect(header?.viewers?.users.map(({ id }) => id)).toEqual(["other"]);
    expect(header?.panelActions.map(({ id }) => id)).toEqual([
      "session-files",
      "session-subagents",
      "session-processes",
    ]);
    pane.disconnect();
    expect(pane.features.header()?.actionsDisabled).toBe(true);
  });

  it("is absent in a compact pane and in the reader of a subagent", async () => {
    const pane = await start();
    pane.inputs.compact.set(true);
    expect(pane.features.header()).toBeNull();
    expect(pane.features.details()).toBeNull();
    pane.inputs.compact.set(false);
    pane.inputs.subagentReader.set({ onBack: vi.fn() });
    expect(pane.features.header()).toBeNull();
    expect(pane.features.details()).not.toBeNull();
  });

  it("lists the versions, and says why they cannot change", async () => {
    const pane = await start();
    vi.spyOn(pane.sessions, "listBranches").mockResolvedValue(branches);
    await pane.engine.loadBranches();
    expect(pane.features.header()).toMatchObject({
      hasVersions: true,
      versions: { branches, query: { status: "ready" }, disabledReason: null },
    });
    pane.disconnect();
    expect(pane.features.header()?.versions.disabledReason).toBeTruthy();
    pane.features.headerActions.selectVersion("two");
    expect(pane.calls("sessions.branches.switch")).toHaveLength(0);
    expect(pane.errors).toEqual([{ message: expect.any(String), expected: true }]);
  });

  it("opens the dashboard only when the session has one", async () => {
    const pane = await start();
    pane.features.headerActions.openDashboard();
    expect(pane.panels.showDashboard).not.toHaveBeenCalled();
    pane.features.headerActions.openAgentSettings("main");
    expect(pane.navigate).toHaveBeenCalledWith("agents", { pathname: expect.any(String) });
    pane.features.headerActions.openParentSession("agent:main:parent");
    expect(pane.inputs.onPaneSessionChange()).toHaveBeenCalledWith("pane", "agent:main:parent");
  });

  it("remembers what the next visit shows first", async () => {
    const pane = await start({ rows: [sessionRow({ color: "green" })] });
    TestBed.tick();
    expect(pane.cachedSessionState()?.chrome).toMatchObject({
      color: "green",
      workspace: { root: "/work/main" },
    });
  });
});

describe("the details", () => {
  it("describe the session and open its subagents", async () => {
    const pane = await start({ rows: [sessionRow({ label: "Garden", sharingRole: "owner" })] });
    const details = pane.features.details();
    expect(details).toMatchObject({
      contentPending: false,
      deferDiscovery: false,
      presentation: "desktop",
      conversationMain: true,
      emptySidebar: true,
    });
    expect(details?.props.selectedSession?.label).toBe("Garden");
    details?.props.onOpenSubagent?.("agent:main:child");
    expect(pane.panels.showSubagents).toHaveBeenCalledWith("agent:main:child");
    expect(pane.panels.navigateMobileHost).toHaveBeenCalledWith(
      expect.objectContaining({ area: "panels", slot: "subagents" }),
    );
    pane.features.mobileActivities().onOpenSubagents();
    expect(pane.panels.showSubagents).toHaveBeenLastCalledWith(null);
  });

  it("are absent for a session of an agent's catalog", async () => {
    const pane = await start();
    pane.host.sessionKey = CATALOG_KEY;
    expect(pane.features.details()).toBeNull();
    expect(pane.features.header()).toMatchObject({ catalog: true, titlePending: undefined });
    expect(pane.features.composer.controls()).toBeNull();
  });
});

describe("the publication", () => {
  const row = (patch: Partial<GatewaySessionRow> = {}) =>
    sessionRow({
      sharingRole: "owner",
      worktree: { id: "garden", branch: "work", repoRoot: "/repo" },
      ...patch,
    });
  const methods = ["sessions.github.options", "sessions.github.publish"];

  it("offers the branch of the worktree, and ends with the pane", async () => {
    const pane = await start({ rows: [row()], methods });
    TestBed.tick();
    expect(pane.features.publication.view()).toMatchObject({ branch: "work" });
    expect(pane.features.details()?.props.githubPublication).toMatchObject({ branch: "work" });
    pane.disconnect();
    TestBed.tick();
    expect(pane.features.publication.view()).toBeUndefined();
  });

  it("is published once with the shared account", async () => {
    const publisher = { source: "system-configured", accountId: 1, login: "system-bot" };
    const answer = Promise.withResolvers<unknown>();
    const pane = await start({
      rows: [row()],
      methods,
      handlers: {
        "sessions.github.options": () => ({
          shared: publisher,
          personal: null,
          pendingPersonal: null,
          latestShared: null,
        }),
        "sessions.github.publish": () => answer.promise,
      },
    });
    const view = () => pane.features.publication.view();
    await vi.waitFor(() => expect(view()?.selection).toMatchObject({ source: "shared" }));
    const publishing = view()?.onPublish?.();
    expect(view()).toMatchObject({ activity: "publish" });
    await view()?.onPublish?.();
    expect(pane.calls("sessions.github.publish")).toHaveLength(1);
    expect(pane.calls("sessions.github.publish")[0]?.[1]).toMatchObject({
      sessionKey: pane.host.sessionKey,
      idempotencyKey: expect.any(String),
    });
    answer.resolve({
      requestId: "bdca439a-e787-4f9f-b5f3-a878c662cc77",
      publisher,
      status: "published",
      url: "https://github.com/team/demo/pull/1",
      message: "Published.",
    });
    await publishing;
    expect(view()).toMatchObject({ activity: null, result: { status: "published" } });
  });

  it.each([
    ["the gateway cannot publish", [], {}],
    ["the worktree was removed", methods, { worktreeState: "removed-fresh" }],
  ] as const)("does not exist when %s", async (_name, advertised, patch) => {
    const pane = await start({ rows: [row(patch)], methods: [...advertised] });
    TestBed.tick();
    expect(pane.features.publication.view()).toBeUndefined();
    expect(pane.features.publication.tasks()).toEqual([]);
    expect(pane.features.mobileActivities().publication).toBeUndefined();
  });
});

describe("the session", () => {
  it("names the machine it runs on, if the gateway knows it", async () => {
    let environments = [{ id: "node:mac", type: "node", label: "Studio", status: "available" }];
    const pane = await start({
      rows: [
        sessionRow({
          placement: {
            state: "active",
            generation: 1,
            createdAtMs: 1,
            updatedAtMs: 1,
            stateChangedAtMs: 1,
            environmentId: "environment-one",
            activeOwnerEpoch: 1,
            workerBundleHash: "a".repeat(64),
            workspaceBaseManifestRef: "manifest-one",
            remoteWorkspaceDir: "/work",
            runner: { deviceId: "mac", kind: "device", status: "available" },
          },
        }),
      ],
      methods: ["environments.list"],
      handlers: { "environments.list": () => ({ environments }) },
    });
    expect(await pane.features.headerActions.readMachineName()).toBe("Studio");
    environments = [];
    expect(await pane.features.headerActions.readMachineName()).toBeUndefined();
    pane.disconnect();
    expect(await pane.features.headerActions.readMachineName()).toBeUndefined();
    expect(pane.calls("environments.list")).toHaveLength(2);
  });

  it("reads the platform with its transcript", async () => {
    const pane = await start({
      methods: ["system.info"],
      handlers: { "system.info": () => ({ platform: "darwin" }) },
    });
    expect(pane.features.header()?.platform).toBeNull();
    pane.features.hydrate();
    await vi.waitFor(() => expect(pane.features.header()?.platform).toBe("darwin"));
  });
});
