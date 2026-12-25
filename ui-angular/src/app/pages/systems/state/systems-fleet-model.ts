import { formatTimeAgo } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SystemsInventoryRow } from "@ui/pages/systems/systems-data.ts";
import {
  busyPercent,
  isMachine,
  lastSeenAt,
  systemAbilities,
} from "@ui/pages/systems/systems-fleet.ts";
import {
  fleetSeries,
  metricSeries,
  systemFacts,
  systemIsStale,
  systemMeasurements,
  type SeriesPoint,
  type SystemsRangeId,
  type SystemsTelemetrySample,
} from "@ui/pages/systems/systems-telemetry.ts";
import {
  formatBytes,
  isSshMachine,
  rangeMs,
  sortMachines,
  systemName,
  systemPlatform,
  systemStatus,
} from "./systems-labels";

/** What the machine and fleet models read besides the row itself. */
export type SystemsReadings = Readonly<{
  history: (id: string) => readonly SystemsTelemetrySample[];
  gatewaySampledAtMs: number | null;
  range: SystemsRangeId;
  now: number;
}>;

/** Undefined means that no machine reports the metric, which is not the same as zero. */
export type SystemsFleetTotals = Readonly<{
  cores: number | undefined;
  /** Cores of the machines that report a load. */
  loadCores: number | undefined;
  load: number | undefined;
  busyPercent: number | undefined;
  memoryUsed: number | undefined;
  memoryTotal: number | undefined;
  diskFree: number | undefined;
  diskTotal: number | undefined;
}>;

export type SystemsMachineCard = Readonly<{
  id: string;
  name: string;
  gateway: boolean;
  /** Reached on demand over SSH: it has no live measurements. */
  ssh: boolean;
  status: SystemsInventoryRow["environment"]["status"];
  stale: boolean;
  chip: string | undefined;
  facts: string;
  busyPercent: number | undefined;
  load: number | undefined;
  loadPoints: readonly SeriesPoint[];
  cores: number | undefined;
  memory: Readonly<{ used: number | undefined; total: number | undefined }>;
  disk: Readonly<{
    used: number | undefined;
    total: number | undefined;
    free: number | undefined;
  }>;
  abilities: ReturnType<typeof systemAbilities>;
}>;

export type SystemsFleet = Readonly<{
  machineCount: number;
  /** Online machines that stay connected, without the SSH ones. */
  onlineCount: number;
  totals: SystemsFleetTotals;
  load: Readonly<{
    points: readonly SeriesPoint[];
    from: number;
    to: number;
    /** The scale should not shrink below this, so a quiet fleet reads as quiet. */
    floorMax: number;
    peak: Readonly<{ at: number; value: number }> | null;
  }>;
  cards: readonly SystemsMachineCard[];
  offline: readonly Readonly<{
    id: string;
    name: string;
    status: SystemsInventoryRow["environment"]["status"];
    /** When it was last heard from, or its status if that is unknown. */
    seen: string;
  }>[];
  inviteMachine: boolean;
}>;

function sum(values: readonly (number | undefined)[]): number | undefined {
  const known = values.filter((value) => value !== undefined);
  return known.length ? known.reduce((total, value) => total + value, 0) : undefined;
}

function fleetTotals(reporting: readonly SystemsInventoryRow[]): SystemsFleetTotals {
  const stats = reporting.flatMap((row) => systemMeasurements(row) ?? []);
  const loaded = stats.filter((entry) => entry.loadAverage !== undefined);
  const disked = stats.filter(
    (entry) => entry.diskTotalBytes !== undefined && entry.diskAvailableBytes !== undefined,
  );
  const load = sum(loaded.map((entry) => entry.loadAverage?.[0]));
  const loadCores = sum(loaded.map((entry) => entry.cpuCount));
  return {
    cores: sum(stats.map((entry) => entry.cpuCount)),
    loadCores,
    load,
    busyPercent:
      load !== undefined && loadCores
        ? Math.min(100, Math.round((load / loadCores) * 100))
        : undefined,
    memoryUsed: sum(stats.map((entry) => entry.memoryTotalBytes - entry.memoryFreeBytes)),
    memoryTotal: sum(stats.map((entry) => entry.memoryTotalBytes)),
    diskFree: sum(disked.map((entry) => entry.diskAvailableBytes)),
    diskTotal: sum(disked.map((entry) => entry.diskTotalBytes)),
  };
}

function machineCard(row: SystemsInventoryRow, readings: SystemsReadings): SystemsMachineCard {
  const facts = systemFacts(row);
  const stats = systemMeasurements(row);
  const platform = systemPlatform(row);
  const total = stats?.diskTotalBytes;
  const free = stats?.diskAvailableBytes;
  const { id, status } = row.environment;
  return {
    id,
    name: systemName(row),
    gateway: id === "gateway",
    ssh: isSshMachine(row),
    status,
    stale: systemIsStale(row, readings.gatewaySampledAtMs, readings.now),
    chip: facts.chip ?? platform,
    facts: [
      facts.cores ? t("systems.cpuCount", { count: String(facts.cores) }) : undefined,
      facts.memoryTotalBytes ? formatBytes(facts.memoryTotalBytes) : undefined,
      facts.chip ? platform : undefined,
    ]
      .filter(Boolean)
      .join(" · "),
    busyPercent: busyPercent(row),
    load: stats?.loadAverage?.[0],
    loadPoints: metricSeries(readings.history(id), "load", readings.now - rangeMs(readings.range)),
    cores: stats?.cpuCount,
    memory: {
      used: stats && stats.memoryTotalBytes - stats.memoryFreeBytes,
      total: stats?.memoryTotalBytes,
    },
    disk: {
      used: total !== undefined && free !== undefined ? total - free : undefined,
      total,
      free,
    },
    abilities: systemAbilities(row),
  };
}

export function buildSystemsFleet(
  rows: readonly SystemsInventoryRow[],
  readings: SystemsReadings,
): SystemsFleet {
  const machines = sortMachines(rows.filter(isMachine));
  const online = machines.filter((row) => row.environment.status === "available");
  const offline = machines.filter((row) => row.environment.status !== "available");
  const reporting = online.filter((row) => systemMeasurements(row));
  const totals = fleetTotals(reporting);
  const from = readings.now - rangeMs(readings.range);
  const points = fleetSeries(
    reporting.map((row) => readings.history(row.environment.id)),
    "load",
    from,
  );
  let peak: { at: number; value: number } | null = null;
  for (const { at, value } of points) {
    if (value !== null && (peak === null || value > peak.value)) {
      peak = { at, value };
    }
  }
  return {
    machineCount: machines.length,
    onlineCount: online.filter((row) => !isSshMachine(row)).length,
    totals,
    load: {
      points,
      from,
      to: readings.now,
      floorMax: Math.max(1, (totals.loadCores ?? 0) * 0.1),
      peak,
    },
    cards: online.map((row) => machineCard(row, readings)),
    offline: offline.map((row) => {
      const seenAt = lastSeenAt(row);
      return {
        id: row.environment.id,
        name: systemName(row),
        status: row.environment.status,
        seen: seenAt === undefined ? systemStatus(row) : formatTimeAgo(readings.now - seenAt),
      };
    }),
    inviteMachine: online.length < 2,
  };
}
