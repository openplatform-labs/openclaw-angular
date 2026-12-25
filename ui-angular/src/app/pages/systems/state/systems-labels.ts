import { registerSystemsEnglish } from "@ui/i18n/locales/en-systems.ts";
import { formatResourceBytes } from "@ui/lib/format.ts";
import { prettifyPlatform } from "@ui/lib/platform-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SystemsInventoryRow } from "@ui/pages/systems/systems-data.ts";
import type { SystemsSortMode, SystemsStatusFilter } from "@ui/pages/systems/systems-state.ts";
import { SYSTEMS_RANGES, type SystemsRangeId } from "@ui/pages/systems/systems-telemetry.ts";

registerEnglishCatalog(registerSystemsEnglish);

export const SYSTEMS_SORT_OPTIONS = [
  { value: "name", labelKey: "systems.alphabetical" },
  { value: "online-first", labelKey: "systems.onlineFirst" },
  { value: "offline-first", labelKey: "systems.offlineFirst" },
] as const satisfies ReadonlyArray<{ value: SystemsSortMode; labelKey: string }>;

export const SYSTEMS_STATUS_OPTIONS = [
  { value: "all", labelKey: "systems.all" },
  { value: "online", labelKey: "systems.online" },
  { value: "offline", labelKey: "systems.offline" },
] as const satisfies ReadonlyArray<{ value: SystemsStatusFilter; labelKey: string }>;

const UNKNOWN = "—";

export const formatLoad = (value: number | undefined) =>
  value === undefined ? UNKNOWN : value.toFixed(2);
export const formatBytes = (value: number | undefined) =>
  value === undefined ? UNKNOWN : formatResourceBytes(value);
export const formatRate = (value: number | undefined) =>
  value === undefined ? UNKNOWN : `${formatResourceBytes(value)}/s`;

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
export const formatClock = (at: number) => clockFormat.format(at);

export function rangeMs(range: SystemsRangeId): number {
  return SYSTEMS_RANGES.find(({ id }) => id === range)!.ms;
}

export function isSshMachine(row: SystemsInventoryRow): boolean {
  return row.environment.id.startsWith("node:ssh:");
}

export function systemName(row: SystemsInventoryRow): string {
  const named =
    row.gatewaySystemInfo?.machineName ?? row.environment.label ?? row.node?.displayName;
  if (named) {
    return named;
  }
  if (row.environment.id === "gateway") {
    return t("systems.host");
  }
  const worker = row.environment.worker;
  return worker?.profileId ? `${worker.providerId} · ${worker.profileId}` : row.environment.id;
}

export function systemKindLabel(row: SystemsInventoryRow): string {
  if (row.environment.id === "gateway") {
    return t("systems.host");
  }
  if (row.environment.type === "node") {
    return t("systems.node");
  }
  const worker = row.environment.worker;
  if (!worker || worker.providerId === "device") {
    return t("systems.device");
  }
  return worker.profileId
    ? t("systems.cloudProfile", { profile: worker.profileId })
    : t("systems.worker");
}

export function systemStatus(row: SystemsInventoryRow): string {
  if (isSshMachine(row)) {
    return t("systems.onDemand");
  }
  const { status } = row.environment;
  return t(
    status === "available"
      ? "systems.online"
      : status === "unavailable"
        ? "systems.offline"
        : `systems.statuses.${status}`,
  );
}

export function systemPlatform(row: SystemsInventoryRow): string | undefined {
  if (isSshMachine(row)) {
    return t("systems.onDemand");
  }
  const platform = row.gatewaySystemInfo?.osLabel ?? row.environment.platform ?? row.node?.platform;
  return platform ? prettifyPlatform(platform, row.node?.deviceFamily) : undefined;
}

/** The identifier without its type prefix, as copied to the clipboard. */
export function rawIdentifier(id: string): string {
  return id.slice(id.indexOf(":") + 1);
}

export function shortIdentifier(id: string): string {
  const raw = rawIdentifier(id);
  return raw.length > 14 ? `${raw.slice(0, 6)}…${raw.slice(-4)}` : raw;
}

export function sortMachines(rows: readonly SystemsInventoryRow[]): SystemsInventoryRow[] {
  return rows.toSorted(
    (a, b) =>
      Number(b.environment.id === "gateway") - Number(a.environment.id === "gateway") ||
      systemName(a).localeCompare(systemName(b), undefined, { numeric: true }),
  );
}
