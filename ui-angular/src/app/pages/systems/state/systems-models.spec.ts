import type { SystemInfoResult } from "@openclaw/gateway-protocol";
import { expect, it } from "vitest";
import type { SystemsInventoryRow } from "@ui/pages/systems/systems-data.ts";
import type { SystemsReadings } from "./systems-fleet-model";
import { buildSystemsFleet } from "./systems-fleet-model";
import { formatBytes, shortIdentifier, systemKindLabel, systemName } from "./systems-labels";
import {
  buildSystemsMachine,
  describeSystemsScreen,
  nearestPoint,
  readSystemsChart,
  type SystemsScreenAccess,
} from "./systems-machine-model";

const GIB = 1024 ** 3;
const NOW = Date.parse("2026-08-01T12:00:00Z");

const info: SystemInfoResult = {
  machineName: "Tower",
  hostname: "tower",
  platform: "darwin",
  release: "1",
  arch: "arm64",
  osLabel: "macOS 27.0.0",
  nodeVersion: "v26",
  pid: 1,
  uptimeMs: 3 * 60 * 60_000,
  cpuCount: 10,
  memoryTotalBytes: 64 * GIB,
  memoryFreeBytes: 48 * GIB,
  disks: [
    { path: "/", totalBytes: 500 * GIB, availableBytes: 100 * GIB },
    { path: "/data", totalBytes: 1_000 * GIB, availableBytes: 900 * GIB },
  ],
};
const gateway = (
  fields: Partial<SystemsInventoryRow["environment"]> = {},
): SystemsInventoryRow => ({
  environment: { id: "gateway", type: "local", status: "available", ...fields },
  gatewaySystemInfo: info,
});
const readings = (fields: Partial<SystemsReadings> = {}): SystemsReadings => ({
  history: () => [],
  gatewaySampledAtMs: NOW,
  range: "1h",
  now: NOW,
  ...fields,
});

it("charts every mounted volume and says how much each one changed", () => {
  const at = (minutesAgo: number, free: number) => ({
    at: NOW - minutesAgo * 60_000,
    stats: {
      ...info,
      disks: [{ path: "/", totalBytes: 500 * GIB, availableBytes: free * GIB }, info.disks![1]!],
    },
  });
  const samples = [at(2, 110), at(1, 105), at(0, 100)];
  const machine = buildSystemsMachine(gateway(), readings({ history: () => samples }), " 1.2 ");
  expect(machine.charts.map(({ id }) => id)).toEqual(["load", "memory", "disk:/", "disk:/data"]);
  const [, memory, root, data] = machine.charts;
  expect(memory?.detail).toBe("25%");
  expect(readSystemsChart(root!, null)).toEqual({
    value: formatBytes(100 * GIB),
    note: `−${formatBytes(10 * GIB)} last hour`,
  });
  expect(readSystemsChart(root!, NOW - 55_000).value).toBe(formatBytes(105 * GIB));
  expect(data?.detail).toBeUndefined();
  expect(machine.collecting).toBe(false);
  expect(machine.connection).toMatchObject({
    version: "1.2",
    gatewayUptime: "3 h",
    identifier: null,
  });
  expect(machine.chips).toContain(`${formatBytes(1_500 * GIB)} disk`);
});

it("marks a connected machine that stopped reporting, but not an offline one", () => {
  const old = readings({ gatewaySampledAtMs: NOW - 60_000 });
  expect(buildSystemsMachine(gateway(), old, undefined).stale).toBe(true);
  expect(buildSystemsMachine(gateway({ status: "unavailable" }), old, undefined).stale).toBe(false);
});

it("leaves totals unknown when no machine reports them", () => {
  const { totals } = buildSystemsFleet([gateway()], readings());
  expect(totals).toMatchObject({ cores: 10, load: undefined, busyPercent: undefined });
  expect(totals.diskFree).toBeUndefined();
  const empty = buildSystemsFleet([{ ...gateway(), gatewaySystemInfo: undefined }], readings());
  expect(empty.totals.cores).toBeUndefined();
  expect(empty.load).toMatchObject({ floorMax: 1, peak: null });
});

it("names devices without a label", () => {
  const worker = (profileId?: string): SystemsInventoryRow => ({
    environment: {
      id: "worker:1",
      type: "worker",
      status: "available",
      worker: {
        providerId: "crabbox",
        profileId,
        state: "ready",
        ageMs: 1,
        attachedSessionIds: [],
        tunnelStatus: "stopped",
      },
    },
  });
  expect(systemName(gateway())).toBe("Tower");
  expect(systemName({ environment: gateway().environment })).toBe("This computer");
  expect(systemName(worker("big"))).toBe("crabbox · big");
  expect(systemName(worker())).toBe("worker:1");
  expect(systemKindLabel(worker("big"))).toBe("Cloud device · big");
  expect(systemKindLabel(worker())).toBe("Cloud device");
  expect(shortIdentifier("node:0123456789abcdef")).toBe("012345…cdef");
});

it("ignores gaps when it looks for the nearest point", () => {
  const points = [
    { at: 0, value: 1 },
    { at: 10, value: null },
    { at: 30, value: 3 },
  ];
  expect(nearestPoint(points, 11)?.value).toBe(1);
  expect(nearestPoint(points, 20)?.value).toBe(3);
  expect(nearestPoint([{ at: 1, value: null }], 1)).toBeUndefined();
});

it("explains what the screen needs", () => {
  const describe = (
    fields: Partial<SystemsInventoryRow["environment"]>,
    access: Partial<SystemsScreenAccess> = {},
  ) =>
    describeSystemsScreen(gateway(fields), {
      canView: false,
      connected: true,
      hostDesktopEnabled: false,
      canPatchConfig: true,
      accessDenied: false,
      ...access,
    });
  expect(describe({ desktopSetup: { state: "needs-server" } })).toMatchObject({
    kind: "setup",
    title: "Turn on Screen Sharing",
    action: "check-again",
    actionHint: null,
  });
  expect(describe({ desktopSetup: { state: "ready" } }, { canPatchConfig: false })).toMatchObject({
    action: "enable",
    actionHint: "A Gateway administrator must enable desktop access.",
  });
  expect(describe({ desktopSetup: { state: "ready" } }, { connected: false })).toMatchObject({
    kind: "hint",
    text: "Screen sharing is unavailable while disconnected.",
  });
  expect(describe({ desktop: true }, { hostDesktopEnabled: true })).toMatchObject({
    kind: "setup",
    action: null,
  });
  expect(describe({})).toMatchObject({ kind: "hint", text: expect.stringContaining("Refresh") });
});
