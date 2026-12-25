import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { WorktreeRecord } from "@openclaw/gateway-protocol/schema/worktrees";
import { WORKTREE_SESSION_OWNER_BATCH_SIZE } from "@openclaw/gateway-protocol/worktree-session-owner-limit";
import { formatCompactMs } from "@ui/lib/format.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { ToastService } from "../../../core/toasts/toast.service";
import {
  worktreeActivity,
  worktreeRepositories,
  worktreeRepositoryLabels,
} from "./worktree-presentation";
import { WorktreesState } from "./worktrees-state.service";

function worktree(id = "worktree-1", overrides: Partial<WorktreeRecord> = {}): WorktreeRecord {
  return {
    id,
    name: id,
    repoFingerprint: "0123456789abcdef",
    repoRoot: "/tmp/repo",
    path: `/tmp/repo/.worktrees/${id}`,
    branch: "main",
    baseRef: "main",
    ownerKind: "manual",
    createdAt: 1,
    lastActiveAt: 1,
    ...overrides,
  };
}

const store = <T>(state: T) => ({ state, subscribe: () => () => undefined });

type Setup = { workspace?: string; roster?: readonly object[] };

function setup(handler: RequestHandler, { workspace, roster }: Setup = {}) {
  const request = vi.fn(handler);
  const source = createGatewayFixture({ client: gatewayClient(request) });
  Object.assign(source.gateway, { subscribeEvents: () => () => undefined });
  const confirm = vi.fn<(options: { title: string }) => Promise<boolean>>(async () => true);
  const navigate = vi.fn(async () => true);
  const toast = vi.fn();
  const agentsList = workspace
    ? { defaultId: "agent", agents: [{ id: "agent", workspace }] }
    : null;
  TestBed.configureTestingModule({
    providers: [
      WorktreesState,
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      {
        provide: APPLICATION_RUNTIME,
        useValue: {
          agents: store({ agentsList }),
          agentSelection: store({ selectedId: "main" }),
          sessions: store({ result: roster ? { sessions: roster } : null }),
        },
      },
      { provide: DialogService, useValue: { confirm } },
      { provide: ToastService, useValue: { show: toast } },
      { provide: NavigationService, useValue: { basePath: "", navigate, location: signal({}) } },
    ],
  });
  const state = TestBed.inject(WorktreesState);
  TestBed.tick();
  const methods = () => request.mock.calls.map(([method]) => method);
  const calls = (method: string) =>
    request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
  return { state, source, request, confirm, navigate, toast, methods, calls };
}

async function ready(view: ReturnType<typeof setup>) {
  await vi.waitFor(() => {
    expect(view.state.phase()).toBe("ready");
    expect(view.state.loading()).toBe(false);
  });
  return view;
}

const listing =
  (...records: WorktreeRecord[]): RequestHandler =>
  async (method) =>
    method === "worktrees.list" ? { worktrees: records } : {};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("worktree list", () => {
  it("sorts by activity and groups active and restorable worktrees", async () => {
    const { state } = await ready(
      setup(
        listing(
          worktree("older", { lastActiveAt: 2 }),
          worktree("removed", { removedAt: 4 }),
          worktree("recent", { lastActiveAt: 3 }),
        ),
      ),
    );
    expect(state.groups().map(({ id, rows }) => [id, rows.map((row) => row.id)])).toEqual([
      ["active", ["recent", "older"]],
      ["restorable", ["removed"]],
    ]);
  });

  it("labels repositories by their shortest distinct suffix", () => {
    const cases = [
      ["/project/", "/project/"],
      ["\\\\server\\share//project/", "share/project"],
      ["C:\\other\\project", "other/project"],
      ["/tmp//same/", "/tmp//same/"],
      ["tmp\\same", "tmp\\same"],
      ["///", "///"],
      ["/tmp/unique", "unique"],
      ["/tmp/unique", "unique"],
    ] as const;
    const records = cases.map(([repoRoot], i) => worktree(`row-${i}`, { repoRoot }));
    for (const order of [records, records.toReversed()]) {
      const labels = worktreeRepositoryLabels(worktreeRepositories(order));
      expect(labels).toEqual(new Map(cases));
    }
  });

  it("tells scheduled cleanup from stopped cleanup", () => {
    const cleanup = { reason: "Save the inner repository first.", attempts: 1 };
    const retryAt = Date.UTC(2032, 0, 2, 12);
    expect(
      worktreeActivity(
        worktree("kept", { cleanup: { ...cleanup, state: "preserved", nextAttemptAt: null } }),
      ),
    ).toEqual({ kind: "stopped", text: "Cleanup stopped", reason: cleanup.reason });
    expect(
      worktreeActivity(
        worktree("scheduled", {
          cleanup: { ...cleanup, state: "retrying", nextAttemptAt: retryAt },
        }),
      ),
    ).toEqual({ kind: "retrying", text: `Will retry after ${formatCompactMs(retryAt)}` });
  });

  it("retries a failed first read", async () => {
    let reads = 0;
    const { state } = setup(async () => {
      if (++reads === 1) {
        throw new Error("List unavailable");
      }
      return { worktrees: [worktree()] };
    });
    expect(state.phase()).toBe("loading");
    expect(state.actionsDisabled()).toBe(true);
    await vi.waitFor(() => expect(state.phase()).toBe("failed"));
    expect(state.error()).toBe("List unavailable");
    expect(state.canRetryList()).toBe(false);
    const retry = state.load();
    expect(state.phase()).toBe("loading");
    await retry;
    expect(state.phase()).toBe("ready");
    expect(state.error()).toBeNull();
    expect(state.actionsDisabled()).toBe(false);
  });

  it("keeps rows through a reconnect and clears them for another client", async () => {
    const view = await ready(setup(listing(worktree())));
    const { state, source } = view;
    source.publish({ phase: "reconnecting" });
    expect(state.records()).toHaveLength(1);
    expect(state.phase()).toBe("ready");
    expect(state.actionsDisabled()).toBe(true);
    source.publish({ phase: "connected" });
    expect(state.refreshing()).toBe(true);
    const next = Promise.withResolvers<unknown>();
    source.publish({ client: gatewayClient(() => next.promise) });
    expect(state.records()).toEqual([]);
    expect(state.phase()).toBe("loading");
    next.resolve({ worktrees: [worktree("replacement")] });
    await vi.waitFor(() => expect(state.records()[0]?.id).toBe("replacement"));
  });

  it("offers list Retry only for a list failure", async () => {
    const view = await ready(setup(listing(worktree())));
    const { state, request, confirm } = view;
    request.mockRejectedValueOnce(new Error("Refresh unavailable"));
    await state.load();
    expect(state.canRetryList()).toBe(true);
    expect(state.records()).toHaveLength(1);
    confirm.mockRejectedValueOnce(new Error("Confirmation unavailable"));
    await state.remove(worktree());
    expect(state.error()).toBe("Confirmation unavailable");
    expect(state.canRetryList()).toBe(false);
    expect(view.methods()).not.toContain("worktrees.remove");
  });
});

describe("owner sessions", () => {
  it("reuses roster rows and looks up the others once, in bounded batches", async () => {
    const held = "agent:main:existing-owner";
    const misses = Array.from(
      { length: WORKTREE_SESSION_OWNER_BATCH_SIZE + 1 },
      (_, index) => `agent:main:off-roster-${index}`,
    );
    const records = [held, ...misses, misses[0]!].map((ownerId, index) =>
      worktree(`checkout-${index}`, { ownerKind: "session", ownerId }),
    );
    const view = setup(
      async (method, params) => {
        if (method === "worktrees.list") {
          return { worktrees: records };
        }
        const { keys } = params as { keys: string[] };
        return {
          sessions: keys.map((key) => ({
            requestedKey: key,
            key,
            agentId: "main",
            displayName: `Owner ${key}`,
          })),
        };
      },
      { roster: [{ key: held, displayName: "Held owner", boardFace: "dashboard" }] },
    );
    const { state } = await ready(view);
    await vi.waitFor(() =>
      expect(state.ownerLink(records.at(-2)!)?.title).toBe(`Owner ${misses.at(-1)}`),
    );
    expect(view.calls("worktrees.sessionOwners")).toEqual([
      { keys: misses.slice(0, -1) },
      { keys: misses.slice(-1) },
    ]);
    const link = state.ownerLink(records[0]!);
    expect(link?.title).toBe("Held owner");
    expect(link?.href).toContain("/dashboard/");
    void link?.open();
    expect(view.navigate).toHaveBeenCalledWith(
      "dashboard",
      expect.objectContaining({ pathname: expect.any(String) }),
    );
    expect(state.ownerLink(worktree())).toBeNull();
  });

  it("keeps an owner name until the refreshed lookup settles", async () => {
    const ownerId = "agent:main:dashboard:off-roster-owner";
    const record = worktree("checkout", { ownerKind: "session", ownerId });
    const lookup = Promise.withResolvers<unknown>();
    let lookups = 0;
    const view = setup(async (method) =>
      method === "worktrees.list"
        ? { worktrees: [record] }
        : ++lookups === 1
          ? { sessions: [{ requestedKey: ownerId, key: ownerId, displayName: "Existing owner" }] }
          : lookup.promise,
    );
    const { state } = await ready(view);
    await vi.waitFor(() => expect(state.ownerLink(record)?.title).toBe("Existing owner"));
    await state.load();
    expect(lookups).toBe(2);
    expect(state.ownerLink(record)?.title).toBe("Existing owner");
    lookup.resolve({ sessions: [] });
    await vi.waitFor(() =>
      expect(state.ownerLink(record)).toMatchObject({ title: null, label: "Session" }),
    );
  });
});

describe("row operations", () => {
  it.each([
    ["success", "Copied", () => Promise.resolve()],
    ["error", "Couldn’t copy. Try again.", () => Promise.reject(new Error("denied"))],
  ])("copies a path and says how it went (%s)", async (severity, message, write) => {
    const writeText = vi.fn(write);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { state, toast } = await ready(setup(listing(worktree())));
    await state.copy("/tmp/repo/checkout");
    expect(writeText).toHaveBeenCalledExactlyOnceWith("/tmp/repo/checkout");
    expect(toast.mock.calls).toEqual([[{ severity, message }]]);
  });

  it("does not start while the list is loading, then deletes and reloads", async () => {
    const view = await ready(setup(listing(worktree())));
    const { state, request, confirm } = view;
    const pending = Promise.withResolvers<unknown>();
    request.mockReturnValueOnce(pending.promise);
    const refreshing = state.load();
    expect(await state.remove(worktree())).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
    pending.resolve({ worktrees: [worktree()] });
    await refreshing;
    request.mockResolvedValueOnce({ removed: true });
    const removing = state.remove(worktree());
    expect(state.operation()).toBe("row");
    expect(state.busy()).toBe(true);
    expect(await removing).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
    expect(view.calls("worktrees.remove")).toEqual([{ id: "worktree-1" }]);
    expect(view.calls("worktrees.list")).toHaveLength(3);
    expect(state.busy()).toBe(false);
  });

  it("retries a preserved cleanup with its own confirmation", async () => {
    const record = worktree("kept", {
      cleanup: { reason: "Busy", attempts: 1, state: "preserved", nextAttemptAt: null },
    });
    const view = await ready(setup(listing(record)));
    await view.state.remove(record);
    expect(view.confirm.mock.calls[0]?.[0].title).toBe("Retry cleanup");
    expect(view.calls("worktrees.remove")).toEqual([{ id: "kept", retryPreserved: true }]);
    expect(view.confirm).toHaveBeenCalledOnce();
  });

  it("asks again before a forced delete and shows the snapshot failure", async () => {
    const view = await ready(
      setup(async (method, params) =>
        method === "worktrees.remove"
          ? { removed: Object.hasOwn(params as object, "force"), snapshotError: "nested gitlink" }
          : { worktrees: [worktree()] },
      ),
    );
    await view.state.remove(worktree());
    expect(view.calls("worktrees.remove")).toEqual([
      { id: "worktree-1" },
      { id: "worktree-1", force: true },
    ]);
    expect(view.confirm).toHaveBeenCalledTimes(2);
    expect(view.state.error()).toBe("nested gitlink");
  });

  it.each(["replacement", "admin loss", "admin loss before force"])(
    "does not delete after %s during confirmation",
    async (transition) => {
      const force = transition === "admin loss before force";
      const view = await ready(
        setup(async (method) =>
          method === "worktrees.remove"
            ? { removed: false, snapshotError: "nested gitlink" }
            : { worktrees: [worktree()] },
        ),
      );
      const { state, source, confirm } = view;
      const confirmation = Promise.withResolvers<boolean>();
      if (force) {
        confirm.mockResolvedValueOnce(true);
      }
      confirm.mockReturnValueOnce(confirmation.promise);
      const removing = state.remove(worktree());
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(force ? 2 : 1));
      const replacement = vi.fn(listing());
      source.publish(
        transition === "replacement"
          ? { client: gatewayClient(replacement) }
          : { hello: gatewayHello([], ["operator.read"]) },
      );
      confirmation.resolve(true);
      await removing;
      expect(view.calls("worktrees.remove")).toEqual(force ? [{ id: "worktree-1" }] : []);
      expect(replacement.mock.calls.map(([method]) => method)).not.toContain("worktrees.remove");
    },
  );

  it.each([
    { refreshFails: false, error: "restore failed: OPENAI_API_KEY=sk-123...cdef" },
    { refreshFails: true, error: "list failed" },
  ])("reloads after a failed restore (refresh fails: $refreshFails)", async (expected) => {
    let lists = 0;
    const view = await ready(
      setup(async (method) => {
        if (method === "worktrees.restore") {
          throw new Error("restore failed: OPENAI_API_KEY=sk-1234567890abcdef");
        }
        if (++lists > 1 && expected.refreshFails) {
          throw new Error("list failed");
        }
        return { worktrees: [worktree()] };
      }),
    );
    await view.state.restore(worktree());
    expect(lists).toBe(2);
    expect(view.state.error()).toBe(expected.error);
    expect(view.state.operation()).toBeNull();
  });

  it.each(["restore", "gc", "create"] as const)(
    "retires a pending %s across a reconnect",
    async (operation) => {
      const pending = Promise.withResolvers<unknown>();
      const view = await ready(
        setup(async (method) =>
          method === `worktrees.${operation}` ? pending.promise : { worktrees: [] },
        ),
      );
      const { state, source } = view;
      state.repositoryChoice.input("/tmp/repo");
      const running = operation === "restore" ? state.restore(worktree()) : state[operation]();
      expect(state.operation()).toBe(operation === "restore" ? "row" : operation);
      source.publish({ phase: "reconnecting" });
      source.publish({ phase: "connected" });
      expect(state.operation()).toBeNull();
      pending.reject(new Error("stale operation error"));
      expect(await running).toBe(false);
      await vi.waitFor(() => expect(state.loading()).toBe(false));
      expect(state.error()).toBeNull();
    },
  );

  it("polls a cleanup job each second and reports a partial result", async () => {
    vi.useFakeTimers();
    const results = [
      { jobId: "job", state: "queued" },
      { jobId: "job", state: "running" },
      { state: "completed", outcome: "partial", issues: [{ reason: "one" }, { reason: "two" }] },
    ];
    const view = setup(async (method) =>
      method === "worktrees.gc" ? results.shift() : { worktrees: [] },
    );
    await vi.advanceTimersByTimeAsync(0);
    const running = view.state.gc();
    await vi.advanceTimersByTimeAsync(999);
    expect(view.calls("worktrees.gc")).toEqual([{}]);
    await vi.advanceTimersByTimeAsync(1_001);
    await running;
    expect(view.calls("worktrees.gc")).toEqual([{}, { jobId: "job" }, { jobId: "job" }]);
    expect(view.state.error()).toBe("one; two");
  });
});

describe("create draft", () => {
  it("opens with the default agent's workspace and reads its branches", async () => {
    const view = await ready(
      setup(
        async (method) =>
          method === "worktrees.branches" ? { branches: [{ name: "main" }] } : { worktrees: [] },
        { workspace: "/fixture/checkout" },
      ),
    );
    const { state } = view;
    state.toggleCreate();
    expect(state.createOpen()).toBe(true);
    expect(state.createRepoRoot()).toBe("/fixture/checkout");
    expect(state.createBranchesRefreshing()).toBe(true);
    await vi.waitFor(() => expect(state.createBranches()).toEqual(["main"]));
    await vi.waitFor(() => expect(state.createBranchesRefreshing()).toBe(false));
    await state.create();
    expect(view.calls("worktrees.create")).toEqual([{ repoRoot: "/fixture/checkout" }]);
    expect(state.createOpen()).toBe(false);
  });

  it("stays locked while creating and keeps the draft when that fails", async () => {
    const created = Promise.withResolvers<unknown>();
    const view = await ready(
      setup(async (method) =>
        method === "worktrees.create"
          ? created.promise
          : method === "worktrees.branches"
            ? { branches: [] }
            : { worktrees: [] },
      ),
    );
    const { state } = view;
    state.toggleCreate();
    state.repositoryChoice.select("/tmp/repo");
    state.setCreateName("retained draft");
    state.baseRefChoice.input("v1.2.3");
    const creating = state.create();
    expect(state.draftDisabled()).toBe(true);
    state.toggleCreate();
    expect(state.createOpen()).toBe(true);
    created.reject(new Error("Creation unavailable"));
    await creating;
    expect(view.calls("worktrees.create")).toEqual([
      { repoRoot: "/tmp/repo", name: "retained draft", baseRef: "v1.2.3" },
    ]);
    expect(state.error()).toBe("Creation unavailable");
    expect(state.createName()).toBe("retained draft");
    expect(state.createOpen()).toBe(true);
    expect(state.draftDisabled()).toBe(false);
  });

  it("stays editable offline and closes when admin access is lost", async () => {
    const view = await ready(setup(listing(worktree())));
    const { state, source } = view;
    state.toggleCreate();
    state.repositoryChoice.input("/tmp/repo");
    expect(state.canCreate()).toBe(true);
    source.publish({ phase: "reconnecting" });
    expect(state.canToggleCreate()).toBe(true);
    expect(state.draftDisabled()).toBe(false);
    expect(state.canCreate()).toBe(false);
    source.publish({ phase: "connected", hello: gatewayHello([], ["operator.read"]) });
    expect(state.createOpen()).toBe(false);
    state.toggleCreate();
    expect(state.createOpen()).toBe(false);
    state.repositoryChoice.commit();
    expect(view.methods()).not.toContain("worktrees.branches");
  });

  it("drops branches of a replaced repository and keeps a typed reference", async () => {
    const old = Promise.withResolvers<unknown>();
    const view = await ready(
      setup(async (method, params) => {
        if (method !== "worktrees.branches") {
          return { worktrees: [] };
        }
        if ((params as { repoRoot: string }).repoRoot === "/tmp/repo") {
          return old.promise;
        }
        throw new Error("No branch catalog");
      }),
    );
    const { state } = view;
    const { repositoryChoice, baseRefChoice } = state;
    repositoryChoice.select("/tmp/repo");
    repositoryChoice.select(repositoryChoice.options().at(-1)!.value);
    expect(repositoryChoice.custom()).toBe(true);
    expect(repositoryChoice.focusRequests()).toBe(1);
    repositoryChoice.input("/srv/custom");
    expect(view.calls("worktrees.branches")).toHaveLength(1);
    repositoryChoice.commit();
    old.resolve({ branches: [{ name: "old-branch" }] });
    await vi.waitFor(() => expect(state.createBranchesRefreshing()).toBe(false));
    expect(state.createBranches()).toEqual([]);
    baseRefChoice.input("v1.2.3");
    expect(baseRefChoice.options().map(({ value }) => value)).toContain("v1.2.3");
    expect(repositoryChoice.custom()).toBe(true);
  });
});
