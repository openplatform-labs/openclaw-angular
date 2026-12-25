import { hostDesktopSetupCopy } from "@ui/components/desktop/host-desktop-setup.ts";
import { formatTimeAgo } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SystemsInventoryRow } from "@ui/pages/systems/systems-data.ts";
import { formatUptime, systemAbilities } from "@ui/pages/systems/systems-fleet.ts";
import {
  latestValue,
  metricSeries,
  systemFacts,
  systemIsStale,
  systemMeasurements,
  volumeSeries,
  type SeriesPoint,
  type SystemsRangeId,
} from "@ui/pages/systems/systems-telemetry.ts";
import type { SystemsReadings } from "./systems-fleet-model";
import {
  formatBytes,
  formatClock,
  formatLoad,
  formatRate,
  rangeMs,
  shortIdentifier,
  systemPlatform,
} from "./systems-labels";

export type SystemsChartLine = Readonly<{
  points: readonly SeriesPoint[];
  tone: "load" | "memory" | "disk" | "network" | "muted";
  /** Drawn behind the main line, for comparison. */
  secondary?: boolean;
}>;

export type SystemsChart = Readonly<{
  /** Unique per machine; every mounted volume has its own `disk:<path>`. */
  id: string;
  label: string;
  hint: string;
  /** The first line is the one whose value is read out. */
  lines: readonly [SystemsChartLine, ...SystemsChartLine[]];
  /** Reference value, such as every core busy. */
  limit?: number;
  /** The scale should not shrink below this. */
  floorMax?: number;
  format: (value: number | undefined) => string;
  detail?: string;
}>;

export type SystemsConnectionFacts = Readonly<{
  version: string | undefined;
  gatewayUptime: string | undefined;
  connected: Readonly<{ label: string; ago: string }> | undefined;
  pairedAtMs: number | undefined;
  /** Shortened for display; null for the Gateway host. */
  identifier: string | null;
}>;

export type SystemsMachine = Readonly<{
  id: string;
  chips: readonly string[];
  /** Has measurements to chart. */
  reporting: boolean;
  /** Connected, but it stopped reporting. */
  stale: boolean;
  /** Too few samples for a meaningful line. */
  collecting: boolean;
  charts: readonly SystemsChart[];
  from: number;
  to: number;
  /** Clock labels at 0, 25, 50 and 75 percent of the range. */
  ticks: readonly string[];
  abilities: ReturnType<typeof systemAbilities>;
  connection: SystemsConnectionFacts;
}>;

function diskDelta(points: readonly SeriesPoint[], range: string): string | undefined {
  const values = points.flatMap(({ value }) => (value === null ? [] : [value]));
  const delta = values.length > 1 ? values.at(-1)! - values[0]! : 0;
  return Math.abs(delta) >= 1024 ** 3
    ? t("systems.diskDelta", {
        value: `${delta > 0 ? "+" : "−"}${formatBytes(Math.abs(delta))}`,
        range,
      })
    : undefined;
}

function machineCharts(
  row: SystemsInventoryRow,
  readings: SystemsReadings,
  from: number,
): SystemsChart[] {
  const samples = readings.history(row.environment.id);
  const stats = systemMeasurements(row);
  const cpuCount = stats?.cpuCount;
  const memoryTotal = stats?.memoryTotalBytes;
  const range = t(`systems.rangeLong.${readings.range satisfies SystemsRangeId}`);
  const ofTotal = (total: number | undefined) =>
    total ? t("systems.ofTotalBytes", { total: formatBytes(total) }) : "";
  const charts: SystemsChart[] = [
    {
      id: "load",
      label: t("systems.load"),
      hint: cpuCount
        ? t("systems.loadHint", { count: String(cpuCount) })
        : t("systems.loadHintBare"),
      lines: [
        { points: metricSeries(samples, "load", from), tone: "load" },
        { points: metricSeries(samples, "load5", from), tone: "muted", secondary: true },
      ],
      limit: cpuCount,
      floorMax: (cpuCount ?? 1) * 0.35,
      format: formatLoad,
    },
    {
      id: "memory",
      label: t("systems.memory"),
      hint: ofTotal(memoryTotal),
      lines: [{ points: metricSeries(samples, "memory", from), tone: "memory" }],
      floorMax: memoryTotal,
      format: formatBytes,
      detail:
        memoryTotal && stats
          ? `${Math.round(((memoryTotal - stats.memoryFreeBytes) / memoryTotal) * 100)}%`
          : undefined,
    },
  ];
  const volumes = stats?.disks ?? [];
  if (volumes.length > 1) {
    // One chart per volume, so a nearly full secondary disk stays visible.
    for (const { path, totalBytes } of volumes) {
      const points = volumeSeries(samples, path, from);
      charts.push({
        id: `disk:${path}`,
        label: t("systems.diskFree"),
        hint: t("systems.volumeHint", { path, total: formatBytes(totalBytes) }),
        lines: [{ points, tone: "disk" }],
        floorMax: totalBytes,
        format: formatBytes,
        detail: diskDelta(points, range),
      });
    }
  } else {
    const points = metricSeries(samples, "disk", from);
    if (points.some(({ value }) => value !== null)) {
      charts.push({
        id: "disk",
        label: t("systems.diskFree"),
        hint: ofTotal(stats?.diskTotalBytes),
        lines: [{ points, tone: "disk" }],
        format: formatBytes,
        detail: diskDelta(points, range),
      });
    }
  }
  const network = metricSeries(samples, "network", from);
  if (network.some(({ value }) => value !== null) || stats?.networkRxBytes !== undefined) {
    charts.push({
      id: "network",
      label: t("systems.network"),
      hint: t("systems.networkHint"),
      lines: [{ points: network, tone: "network" }],
      floorMax: 64 * 1024,
      format: formatRate,
    });
  }
  return charts;
}

export function buildSystemsMachine(
  row: SystemsInventoryRow,
  readings: SystemsReadings,
  gatewayVersion: string | undefined,
): SystemsMachine {
  const { id, status } = row.environment;
  const gateway = id === "gateway";
  const online = status === "available";
  const facts = systemFacts(row);
  const from = readings.now - rangeMs(readings.range);
  const connectedAt = gateway
    ? undefined
    : (row.node?.connectedAtMs ?? row.node?.lastConnectedAtMs);
  return {
    id,
    chips: [
      facts.chip,
      facts.cores ? t("systems.cpuCount", { count: String(facts.cores) }) : undefined,
      facts.memoryTotalBytes
        ? t("systems.memoryChip", { value: formatBytes(facts.memoryTotalBytes) })
        : undefined,
      facts.diskTotalBytes
        ? t("systems.diskChip", { value: formatBytes(facts.diskTotalBytes) })
        : undefined,
      systemPlatform(row),
      facts.uptimeMs === undefined
        ? undefined
        : t("systems.uptime", { value: formatUptime(facts.uptimeMs) }),
    ].filter((chip): chip is string => Boolean(chip)),
    reporting: systemMeasurements(row) !== undefined,
    stale: online && systemIsStale(row, readings.gatewaySampledAtMs, readings.now),
    collecting: readings.history(id).length < 3,
    charts: machineCharts(row, readings, from),
    from,
    to: readings.now,
    ticks: [0, 0.25, 0.5, 0.75].map((part) => formatClock(from + (readings.now - from) * part)),
    abilities: systemAbilities(row),
    connection: {
      version: (gateway ? gatewayVersion?.trim() : facts.version) || undefined,
      gatewayUptime:
        gateway && row.gatewaySystemInfo ? formatUptime(row.gatewaySystemInfo.uptimeMs) : undefined,
      connected: connectedAt
        ? {
            label: t(online ? "systems.connected" : "systems.lastConnected"),
            ago: formatTimeAgo(readings.now - connectedAt),
          }
        : undefined,
      pairedAtMs: row.node?.approvedAtMs || undefined,
      identifier: gateway ? null : shortIdentifier(id),
    },
  };
}

/** The closest point that has a value. */
export function nearestPoint(points: readonly SeriesPoint[], at: number): SeriesPoint | undefined {
  let best: SeriesPoint | undefined;
  for (const point of points) {
    if (point.value !== null && (!best || Math.abs(point.at - at) < Math.abs(best.at - at))) {
      best = point;
    }
  }
  return best;
}

/** The value and note beside a chart, for the latest reading or the shared cursor's time. */
export function readSystemsChart(
  chart: SystemsChart,
  cursorAt: number | null,
): { value: string; note: string } {
  const [{ points }] = chart.lines;
  if (cursorAt === null) {
    return { value: chart.format(latestValue(points)), note: chart.detail ?? "" };
  }
  const point = nearestPoint(points, cursorAt);
  return {
    value: chart.format(point?.value ?? undefined),
    note: formatClock(point?.at ?? cursorAt),
  };
}

export type SystemsScreen =
  | Readonly<{ kind: "ready"; text: string }>
  | Readonly<{ kind: "hint"; text: string }>
  | Readonly<{
      kind: "setup";
      title: string;
      hint: string;
      detail: string | null;
      /** What the setup offers next; null while enabled access comes up. */
      action: "enable" | "check-again" | null;
      actionHint: string | null;
    }>;

export type SystemsScreenAccess = Readonly<{
  canView: boolean;
  connected: boolean;
  hostDesktopEnabled: boolean;
  canPatchConfig: boolean;
  accessDenied: boolean;
}>;

export function describeSystemsScreen(
  row: SystemsInventoryRow,
  access: SystemsScreenAccess,
): SystemsScreen {
  if (access.canView) {
    return { kind: "ready", text: t("systems.screenReady") };
  }
  const { id, desktop, desktopSetup: setup, status } = row.environment;
  const gateway = id === "gateway";
  const enabled = access.hostDesktopEnabled;
  // While the Gateway is away, availability is unknown.
  if (!access.connected) {
    return { kind: "hint", text: t("systems.screenDisconnectedHint") };
  }
  if (status !== "available") {
    return { kind: "hint", text: t("systems.offlineHint") };
  }
  if (gateway && (setup || (desktop && enabled && access.canPatchConfig))) {
    const mac = systemPlatform(row)?.startsWith("macOS") === true;
    const copy = hostDesktopSetupCopy(setup?.state, mac, enabled);
    const ready = setup?.state === "ready" || setup?.state === "managed";
    return {
      kind: "setup",
      title: t(copy.title),
      hint: t(copy.hint),
      detail: (setup?.state === "unsupported" && setup.detail) || null,
      action: enabled ? null : ready ? "enable" : "check-again",
      actionHint:
        !enabled && ready
          ? t(
              access.canPatchConfig
                ? "systems.desktopSetupApplyHint"
                : "systems.desktopSetupAdminHint",
            )
          : null,
    };
  }
  if (!desktop) {
    return {
      kind: "hint",
      text: t(gateway ? "systems.noHostDesktopHint" : "systems.noDesktopHint"),
    };
  }
  return {
    kind: "hint",
    text: t(access.accessDenied ? "systems.desktopAccessRequired" : "systems.accessHint"),
  };
}
