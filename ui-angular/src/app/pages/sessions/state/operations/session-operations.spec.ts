import { TestBed } from "@angular/core/testing";
import { SESSIONS_PATCH_MANY_MAX_TARGETS } from "@openclaw/gateway-protocol/schema/sessions-patch";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { changeSessionPlacement } from "@ui/components/session-placement.runtime.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { BoundAutomationCards } from "../../../../shared/session-actions/views/bound-automation-cards";
import {
  confirmDialog,
  createSessionsFixture,
  mountToasts,
  openLoadedPage,
  sessionRow,
  sessionsResult,
  shownKeys,
  useSessionsTestEnvironment,
} from "../testing/sessions-fixture";
import type { SessionPlacementPresentation } from "./placement-picker";

useSessionsTestEnvironment();

describe("archiving a session with nested sessions", () => {
  async function openTree(rejected?: { key: string; message: string }) {
    const root = sessionRow("root", { label: "Release" });
    const child = sessionRow("child", { parentSessionKey: root.key });
    root.childSessions = [child.key];
    const fixture = createSessionsFixture({
      "sessions.list": ({ spawnedBy }) =>
        spawnedBy
          ? sessionsResult(spawnedBy === root.key ? [child] : [], {
              hasMore: false,
              nextOffset: null,
            })
          : sessionsResult([root, child]),
      "sessions.describe": () => ({ session: root }),
      "sessions.patch": () => ({
        ok: true,
        path: "",
        key: root.key,
        entry: { sessionId: root.sessionId },
      }),
      "sessions.patchMany": ({ targets }) => ({
        outcomes: (targets as { key: string; agentId?: string }[]).map((target) =>
          target.key === rejected?.key
            ? { ...target, ok: false, error: { code: "UNAVAILABLE", message: rejected.message } }
            : { ...target, ok: true },
        ),
      }),
    });
    const toasts = mountToasts();
    const { store } = await openLoadedPage(fixture);
    store.openMenu(root, { x: 1, y: 2 });
    store.runMenuAction({ kind: "toggle-archived" });
    return { root, child, fixture, toasts, store, prompt: await confirmDialog() };
  }

  it("writes the children first when the whole tree is confirmed", async () => {
    const { root, child, fixture, toasts, store, prompt } = await openTree();
    expect(prompt.alternativeLabel).toBeTruthy();
    prompt.confirm();
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([]));
    expect(fixture.calls("sessions.patchMany")).toEqual([]);
    await toasts.dismiss();
    await vi.waitFor(() => expect(fixture.calls("sessions.patchMany")).toHaveLength(1));
    expect(fixture.calls("sessions.patchMany")[0]).toMatchObject({
      patch: { archived: true },
      targets: [
        { key: child.key, expectedSidebarAncestors: [{ key: root.key }] },
        { key: root.key, expectedSessionId: root.sessionId },
      ],
    });
  });

  it("names the session that could not be archived with the others", async () => {
    const { root, toasts, store, prompt } = await openTree({
      key: "agent:main:root",
      message: "A run has just started",
    });
    prompt.confirm();
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([]));
    await toasts.dismiss();
    await vi.waitFor(() => expect(store.errorMessage()).toBe("Release: A run has just started"));
    expect(shownKeys(store)).toContain(root.key);
  });

  it("archives only the parent when that is chosen", async () => {
    const { root, child, fixture, toasts, store, prompt } = await openTree();
    prompt.chooseAlternative();
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([child.key]));
    await toasts.dismiss();
    await vi.waitFor(() => expect(fixture.calls("sessions.patch")).toHaveLength(1));
    expect(fixture.calls("sessions.patch")[0]).toMatchObject({ key: root.key, archived: true });
    expect(fixture.calls("sessions.patchMany")).toEqual([]);
  });
});

describe("archiving more sessions than one request takes", () => {
  it.each([
    { second: "is refused", error: "Session 100: Archive storage is full", left: 1 },
    { second: "fails", error: "Gateway timeout", left: 1 },
  ])("keeps the first batch when the second $second", async ({ second, error, left }) => {
    const rows = Array.from({ length: SESSIONS_PATCH_MANY_MAX_TARGETS + 1 }, (_, index) =>
      sessionRow(`s${index}`, { label: `Session ${index}`, updatedAt: 1_000 - index }),
    );
    const archived = new Set<string>();
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult(rows.filter(({ key }) => !archived.has(key))),
      "sessions.patchMany": ({ targets }) => {
        const keys = (targets as { key: string }[]).map(({ key }) => key);
        if (keys.length === 1) {
          if (second === "fails") {
            throw new Error(error);
          }
          const reason = { code: "UNAVAILABLE", message: "Archive storage is full" };
          return { outcomes: [{ ok: false, key: keys[0], error: reason }] };
        }
        keys.forEach((key) => archived.add(key));
        return { outcomes: keys.map((key) => ({ ok: true, key })) };
      },
    });
    const toasts = mountToasts();
    const { store } = await openLoadedPage(fixture);
    store.selectKeys(rows.map(({ key }) => key));
    await store.archiveSelected();
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([]));
    await toasts.dismiss();
    await vi.waitFor(() => expect(store.errorMessage()).toBe(error));
    expect(
      fixture.calls("sessions.patchMany").map((params) => {
        const { targets } = params as { targets: unknown[] };
        return targets.length;
      }),
    ).toEqual([SESSIONS_PATCH_MANY_MAX_TARGETS, 1]);
    await vi.waitFor(() => expect(shownKeys(store)).toHaveLength(left));
  });
});

describe("restoring an archived session", () => {
  async function openArchive() {
    const target = sessionRow("notes", { archived: true });
    const sibling = sessionRow("review", { archived: true });
    const state = { rows: [target, sibling] };
    const reply = Promise.withResolvers<unknown>();
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult(state.rows),
      "sessions.describe": () => ({ session: { ...target, archived: false } }),
      "sessions.patch": () => reply.promise,
    });
    const { store } = await openLoadedPage(fixture);
    store.setStatusFilter("archived");
    await vi.waitFor(() => expect(shownKeys(store)).toHaveLength(2));
    await vi.waitFor(() => expect(store.loading()).toBe(false));
    store.toggleSelect(target.key);
    store.openMenu(target, { x: 1, y: 2 });
    store.runMenuAction({ kind: "toggle-archived" });
    expect(shownKeys(store)).toEqual([sibling.key]);
    return { target, sibling, state, reply, fixture, store };
  }

  it("keeps the row away once the gateway accepts", async () => {
    const { target, sibling, state, reply, store } = await openArchive();
    state.rows = [sibling];
    reply.resolve({ ok: true, path: "", key: target.key, entry: { sessionId: target.sessionId } });
    await vi.waitFor(() => expect(store.commandPending()).toBe(false));
    expect(shownKeys(store)).toEqual([sibling.key]);
    expect(store.selectedKeys().size).toBe(0);
  });

  it("shows the row and its selection again after a rejection", async () => {
    const { target, sibling, reply, store } = await openArchive();
    reply.reject(new Error("Restore not permitted"));
    await vi.waitFor(() => expect(store.errorMessage()).toContain("Restore not permitted"));
    expect(shownKeys(store)).toEqual([target.key, sibling.key]);
    expect([...store.selectedKeys()]).toEqual([target.key]);
  });
});

describe("working offline", () => {
  it.each(["archive", "restore", "delete"] as const)(
    "queues %s and writes it once after the reconnect",
    async (action) => {
      const row = sessionRow("a", { archived: action === "restore" });
      let stored: GatewaySessionRow | null = row;
      const fixture = createSessionsFixture({
        "sessions.list": () => sessionsResult(stored ? [stored] : []),
        "sessions.describe": () => ({ session: stored }),
        "sessions.patch": ({ archived }) => {
          stored = { ...row, archived: archived === true };
          return { ok: true, path: "", key: row.key, entry: { sessionId: row.sessionId } };
        },
        "sessions.delete": () => {
          stored = null;
          return { ok: true, key: row.key, deleted: true, archived: [] };
        },
      });
      const toasts = mountToasts();
      const queue = fixture.attachOfflineQueue();
      const { gateway } = fixture.context;
      const { store } = await openLoadedPage(fixture);
      if (action === "restore") {
        store.setStatusFilter("archived");
      }
      await vi.waitFor(() => expect(store.loading()).toBe(false));
      expect(shownKeys(store)).toEqual([row.key]);
      fixture.emit({ phase: "reconnecting" });
      const before = fixture.request.mock.calls.length;
      store.openMenu(row, { x: 1, y: 2 });
      store.runMenuAction({ kind: action === "delete" ? "delete" : "toggle-archived" });
      if (action === "archive") {
        await toasts.dismiss();
      } else if (action === "delete") {
        (await confirmDialog()).confirm();
      }
      await vi.waitFor(() => expect(gateway.snapshot.deferredIntentCount).toBe(1));
      store.runMenuAction({ kind: "fork" });
      expect(gateway.snapshot.deferredIntentCount).toBe(1);
      expect(fixture.request.mock.calls).toHaveLength(before);

      fixture.emit({ phase: "connected" });
      await queue.flush();
      const writes = fixture.request.mock.calls
        .filter(([method]) => /patch|delete|create/u.test(method))
        .map(([method, params]) => [method, params]);
      expect(writes).toEqual([
        [
          action === "delete" ? "sessions.delete" : "sessions.patch",
          expect.objectContaining({
            key: row.key,
            expectedSessionId: row.sessionId,
            ...(action === "delete" ? {} : { archived: action === "archive" }),
          }),
        ],
      ]);
      await vi.waitFor(() => expect(shownKeys(store)).toEqual([]));
    },
  );
});

describe("a workspace that an offline device still holds", () => {
  const source = { generation: 5, environmentId: "device-environment", ownerEpoch: 70 };

  async function openRemoval(action: "archive" | "delete", sessionId = "a-id") {
    const row = sessionRow("a", { label: "Offline work" });
    let removed = false;
    let moved = false;
    const remove = () => {
      if (!moved) {
        throw new GatewayRequestError({
          code: "UNAVAILABLE",
          message: "The session has an unrecovered workspace result.",
          details: {
            code: "SESSION_WORKSPACE_RECOVERY_REQUIRED",
            cause: "device_offline",
            recoveryAction: "continue_on_gateway",
            sessionId,
            source,
          },
        });
      }
      removed = true;
      return action === "delete"
        ? { ok: true, key: row.key, deleted: true, archived: [] }
        : { ok: true, path: "", key: row.key, entry: { sessionId: row.sessionId } };
    };
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult(removed ? [] : [row]),
      "sessions.describe": () => ({ session: row }),
      "sessions.patch": remove,
      "sessions.delete": remove,
      "sessions.move": () => {
        moved = true;
        return { ok: true };
      },
    });
    const toasts = mountToasts();
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: action === "delete" ? "delete" : "toggle-archived" });
    if (action === "delete") {
      (await confirmDialog()).confirm();
    } else {
      await toasts.dismiss();
    }
    const attempts = () =>
      fixture.calls(action === "delete" ? "sessions.delete" : "sessions.patch");
    await vi.waitFor(() => expect(attempts()).toHaveLength(1));
    return { row, fixture, store, attempts };
  }

  it.each(["archive", "delete"] as const)(
    "gives up the unsynced files after a confirmation, then repeats the %s",
    async (action) => {
      const { row, fixture, store, attempts } = await openRemoval(action);
      const prompt = await confirmDialog();
      expect(prompt.title).toBe("Discard unsynced changes?");
      expect(prompt.message).toContain("Offline work");
      expect(prompt.confirmLabel).toBe(`Discard changes and ${action}`);
      expect(fixture.calls("sessions.move")).toEqual([]);
      prompt.confirm();
      await vi.waitFor(() => expect(attempts()).toHaveLength(2));
      expect(fixture.calls("sessions.move")).toEqual([
        expect.objectContaining({
          key: row.key,
          expected: source,
          target: { kind: "gateway" },
          abandonSource: true,
        }),
      ]);
      await vi.waitFor(() => expect(shownKeys(store)).toEqual([]));
      expect(store.error()).toBeNull();
    },
  );

  it.each(["archive", "delete"] as const)(
    "keeps the session and says why when the %s is not confirmed",
    async (action) => {
      const { row, fixture, store, attempts } = await openRemoval(action);
      (await confirmDialog()).cancel();
      await vi.waitFor(() => expect(store.errorMessage()).toContain("unrecovered workspace"));
      expect(shownKeys(store)).toEqual([row.key]);
      expect(attempts()).toHaveLength(1);
      expect(fixture.calls("sessions.move")).toEqual([]);
    },
  );

  it("does not offer to discard the files of another session", async () => {
    const { store, attempts } = await openRemoval("delete", "replacement-id");
    await vi.waitFor(() => expect(store.errorMessage()).toContain("unrecovered workspace"));
    expect(TestBed.inject(DialogService).dialogs()).toEqual([]);
    expect(attempts()).toHaveLength(1);
  });
});

describe("restarting a session from an open surface", () => {
  it("shows the choice there and restarts the failed placement on the gateway", async () => {
    const row = sessionRow("a", {
      placement: {
        state: "failed",
        generation: 3,
        createdAtMs: 1,
        updatedAtMs: 1,
        stateChangedAtMs: 1,
        recoveryError: "Worker lost",
        recoveryAction: "restart",
      },
    });
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "environments.list": () => ({ environments: [], profiles: [] }),
      "sessions.reclaim": () => ({ ok: true }),
    });
    onTestFinished(() => fixture.sessions.dispose());
    const release = vi.fn();
    const publishError = vi.fn();
    const { gateway } = fixture.context;
    await changeSessionPlacement({
      client: fixture.client,
      gatewaySnapshot: gateway.snapshot,
      currentGatewaySnapshot: () => gateway.snapshot,
      requiredProfile: () => undefined,
      mode: "recover",
      presentation: ({ choice }: Parameters<SessionPlacementPresentation>[0]) => {
        expect(choice.mode).toBe("restart");
        void vi
          .waitFor(() => expect(choice.status()).toBe("ready"))
          .then(() => {
            choice.select("gateway");
            choice.submit();
          });
        return release;
      },
      pendingKey: null,
      row,
      fallbackAgentId: "main",
      isCurrent: () => true,
      currentRow: () => row,
      onPendingChange: () => undefined,
      publishError,
      reconcileMutation: (agentId) => fixture.sessions.reconcileMutation(agentId),
    });
    expect(publishError).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledOnce();
    expect(fixture.calls("sessions.reclaim")).toEqual([
      { key: row.key, agentId: "main", recoverToGateway: { expectedGeneration: 3 } },
    ]);
  });
});

describe("stopping a cloud worker", () => {
  it("confirms, pauses startup recovery, and reclaims the session", async () => {
    const placement: NonNullable<GatewaySessionRow["placement"]> = {
      state: "active",
      generation: 1,
      createdAtMs: 1,
      updatedAtMs: 1,
      stateChangedAtMs: 1,
      environmentId: "environment-1",
      activeOwnerEpoch: 1,
      workerBundleHash: "a".repeat(64),
      workspaceBaseManifestRef: "manifest",
      remoteWorkspaceDir: "/workspace",
    };
    const row = sessionRow("cloud", { displayName: "Cloud task", placement });
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.reclaim": () => ({ ok: true }),
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    expect(store.menu()?.cloudWorkerStopAllowed).toBe(true);
    store.runMenuAction({ kind: "stop-cloud-worker" });
    const prompt = await confirmDialog();
    expect(prompt.details).toBe("Session: Cloud task");
    prompt.confirm();
    await vi.waitFor(() => expect(store.commandPending()).toBe(false));
    expect(fixture.calls("sessions.reclaim")).toEqual([{ key: row.key, agentId: "main" }]);
    expect(store.error()).toBeNull();
  });
});

describe("deleting a session with automations", () => {
  it("lists the automations the delete would stop", async () => {
    const row = sessionRow("a", { hasAutomation: true });
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "cron.list": () => ({
        jobs: [
          {
            id: "job",
            name: "Nightly report",
            enabled: true,
            sessionKey: row.key,
            schedule: { kind: "cron", expr: "0 3 * * *", tz: "UTC" },
          },
        ],
        total: 1,
      }),
    });
    fixture.allow({ methods: ["cron.list"] });
    const { store } = await openLoadedPage(fixture);
    store.toggleSelect(row.key);
    const deletion = store.deleteSelected();
    const prompt = await confirmDialog();
    expect(prompt.details).toMatchObject({
      component: BoundAutomationCards,
      inputs: { jobs: [{ id: "job", name: "Nightly report" }], total: 1 },
    });
    prompt.cancel();
    await deletion;
  });
});
