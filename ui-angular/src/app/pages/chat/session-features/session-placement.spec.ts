import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { sessionRow } from "../live-events/testing/live-chat-fixture";
import {
  provideSessionWorkerStopDialog,
  SessionWorkerStop,
} from "./substitutes/session-worker-stop-dialog";
import { createPaneDouble, type PaneDoubleInit } from "./testing/pane-double";

@Component({ template: "" })
class StopDialog {}

beforeEach(() => {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideSessionWorkerStopDialog(StopDialog)] });
});
afterEach(() => vi.restoreAllMocks());

const row = (key = "agent:main:worker"): GatewaySessionRow =>
  sessionRow({
    key,
    placement: {
      state: "active",
      generation: 1,
      createdAtMs: 1,
      updatedAtMs: 1,
      stateChangedAtMs: 1,
      environmentId: "worker:cloud",
      activeOwnerEpoch: 1,
      workerBundleHash: "a".repeat(64),
      workspaceBaseManifestRef: "manifest",
      remoteWorkspaceDir: "/workspace",
    },
  });

async function start(init: PaneDoubleInit = {}) {
  const pane = createPaneDouble({
    rows: [row()],
    sessionKey: "agent:main:worker",
    methods: ["sessions.reclaim"],
    ...init,
  });
  await pane.listSessions();
  return { ...pane, placement: pane.createPlacement() };
}

async function stopDialog(): Promise<SessionWorkerStop> {
  const dialogs = TestBed.inject(DialogService);
  await vi.waitFor(() => expect(dialogs.active()).not.toBeNull());
  const dialog = dialogs.active();
  const state = dialog?.kind === "custom" ? dialog.data : undefined;
  if (!(state instanceof SessionWorkerStop)) {
    throw new Error("the dialog has no state");
  }
  return state;
}

it("stops the machine only after the user confirms", async () => {
  const answer = Promise.withResolvers<unknown>();
  const pane = await start({ handlers: { "sessions.reclaim": () => answer.promise } });
  const change = pane.placement.change(row(), "reclaim");
  const dialog = await stopDialog();
  expect(pane.calls("sessions.reclaim")).toHaveLength(0);
  const confirming = dialog.confirm();
  await vi.waitFor(() => expect(pane.calls("sessions.reclaim")).toHaveLength(1));
  expect(pane.placement.reclaimingKey()).toBe("agent:main:worker");
  expect(dialog.pending()).toBe(true);
  expect(TestBed.inject(DialogService).active()?.cancel()).toBe(false);
  answer.resolve({ ok: true });
  await confirming;
  await change;
  expect(pane.placement.reclaimingKey()).toBeNull();
  expect(pane.errors).toEqual([]);
  expect(TestBed.inject(DialogService).active()).toBeNull();
});

it("keeps the dialog for another try when stopping fails", async () => {
  const pane = await start({
    handlers: {
      "sessions.reclaim": () => {
        throw new Error("machine busy");
      },
    },
  });
  const change = pane.placement.change(row(), "reclaim");
  const dialog = await stopDialog();
  await dialog.confirm();
  expect(pane.errors).toEqual([{ message: "machine busy", expected: false }]);
  expect(pane.placement.reclaimingKey()).toBeNull();
  expect(TestBed.inject(DialogService).active()?.cancel()).toBe(true);
  await change;
});

it("does not stop the machine after the connection changed", async () => {
  const pane = await start();
  const change = pane.placement.change(row(), "reclaim");
  const dialog = await stopDialog();
  pane.disconnect();
  pane.reconnect();
  await dialog.confirm();
  await change;
  expect(pane.calls("sessions.reclaim")).toHaveLength(0);
});

it("does nothing without a connection or a permission", async () => {
  const pane = await start({ methods: [] });
  await pane.placement.change(row(), "reclaim");
  expect(pane.errors).toHaveLength(1);
  pane.disconnect();
  await pane.placement.change(row(), "reclaim");
  expect(pane.errors).toHaveLength(1);
  expect(TestBed.inject(DialogService).active()).toBeNull();
});
