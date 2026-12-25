import type { ShellView } from "@ui/app/app-shell-view-state.ts";
import { connectionAnnouncement, readFirstConnection } from "./connection-view";
import { mountFrame } from "./testing/frame-fixture";

type Snapshot = Partial<ShellView["gatewaySnapshot"]>;

async function firstConnection() {
  const { frame } = await mountFrame("/usage");
  const base = frame.view();
  return (connectionStatus: ShellView["connectionStatus"], snapshot: Snapshot = {}) =>
    readFirstConnection({
      initialGatewayConnection: true,
      connectionStatus,
      gatewaySnapshot: { ...base.gatewaySnapshot, ...snapshot },
    });
}

it("tells whether the first connection still tries, waits, or needs the person", async () => {
  const read = await firstConnection();
  const offline = { phase: "offline", offlineStable: true, reconnectAt: undefined } as const;
  expect(read(null)).toMatchObject({ state: "connecting", busy: true, canRetry: false });
  expect(read("connecting", { offlineStable: true })).toMatchObject({ state: "reconnecting" });
  expect(read("offline", offline)).toMatchObject({ state: "offline", busy: false, canRetry: true });
  expect(read("offline", { ...offline, reconnectAt: 1 })).toMatchObject({ state: "reconnecting" });
  expect(read("offline", { ...offline, phase: "reconnecting" })).toMatchObject({
    state: "connecting",
    canRetry: false,
  });
  expect(read("suspended")).toMatchObject({ state: "paused", busy: false });
  expect(read("reload-required")).toMatchObject({ state: "reload", busy: false });
  expect(read("starting")?.title).not.toContain("connection.workspace");
});

it("announces the connection, and leaves a reload to the notice about it", async () => {
  const { frame, connect, fixture, shown } = await mountFrame("/usage");
  const view = frame.view();
  const lost = {
    gatewayStatus: { ...view.gatewayStatus, queuedCount: 2 },
    gatewayConnected: false,
    shellConnectionStatus: "offline",
  } as const;
  const card = { ...view.floatingUpdateCard, refreshRequired: false };
  expect(connectionAnnouncement({ ...lost, floatingUpdateCard: card })).toMatch(/ · .*2/u);
  expect(
    connectionAnnouncement({ ...lost, floatingUpdateCard: { ...card, refreshRequired: true } }),
  ).toBe("");
  await connect();
  await fixture.whenStable();
  expect(shown.firstConnection()).toBeNull();
  expect(shown.connectionAnnouncement()).not.toBe("");
});
