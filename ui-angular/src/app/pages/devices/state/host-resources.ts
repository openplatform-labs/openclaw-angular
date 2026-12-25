import type { SystemInfoResult } from "@openclaw/gateway-protocol";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerWorkerCapacityEnglish } from "@ui/i18n/locales/en-worker-capacity.ts";
import { formatResourceBytes, formatTimeAgo } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerDevicesEnglish);
registerEnglishCatalog(registerWorkerCapacityEnglish);

export type HostResources = Pick<
  SystemInfoResult,
  | "cpuCount"
  | "loadAverage"
  | "memoryTotalBytes"
  | "memoryFreeBytes"
  | "diskTotalBytes"
  | "diskAvailableBytes"
>;

export type HostResource = {
  name: "load" | "memory" | "disk";
  label: string;
  value: string;
  title: string;
  /** For a meter, from 0 to 100. */
  percent: number;
  /** "stale": last known values of a device that is offline. */
  tone: "ok" | "warn" | "danger" | "stale";
};

export type HostResourceView = {
  resources: readonly HostResource[];
  /** When the values were read, for a device that is offline. */
  lastKnown: string | null;
};

export function hostResources(
  stats: HostResources | null | undefined,
  lastKnownAtMs?: number,
): HostResourceView {
  const resources = stats ? readResources(stats) : [];
  if (lastKnownAtMs === undefined) {
    return { resources, lastKnown: null };
  }
  const lastKnown = t("devices.inventory.lastKnown", {
    time: formatTimeAgo(Math.max(0, Date.now() - lastKnownAtMs)),
  });
  return {
    resources: resources.map((resource) => ({
      ...resource,
      title: `${resource.title} · ${lastKnown}`,
      tone: "stale",
    })),
    lastKnown,
  };
}

/** Resources that are running short on a live host, or null. */
export function hostPressure(
  stats: HostResources | null | undefined,
): { kind: "warn" | "danger"; parts: string[] } | null {
  const pressured = stats ? readResources(stats).filter(({ tone }) => tone !== "ok") : [];
  return pressured.length > 0
    ? {
        kind: pressured.some(({ tone }) => tone === "danger") ? "danger" : "warn",
        parts: pressured.map(({ label, value }) => `${label} ${value}`),
      }
    : null;
}

function readResources(stats: HostResources): HostResource[] {
  const resources: HostResource[] = [];
  if (stats.loadAverage && stats.cpuCount > 0) {
    const [current] = stats.loadAverage;
    resources.push({
      name: "load",
      ...level((current / stats.cpuCount) * 100, 70, 100),
      label: t("devices.inventory.loadFact"),
      value: current.toFixed(1),
      title: t("devices.inventory.loadTitle", {
        averages: stats.loadAverage.map((value) => value.toFixed(2)).join(" / "),
        cores: String(stats.cpuCount),
      }),
    });
  }
  if (stats.memoryTotalBytes > 0 && stats.memoryFreeBytes >= 0) {
    const usedBytes = stats.memoryTotalBytes - stats.memoryFreeBytes;
    const used = formatResourceBytes(usedBytes);
    const total = formatResourceBytes(stats.memoryTotalBytes);
    const unit = total.slice(total.lastIndexOf(" "));
    resources.push({
      name: "memory",
      ...level((usedBytes / stats.memoryTotalBytes) * 100),
      label: t("devices.inventory.memoryFact"),
      value: `${used.endsWith(unit) ? used.slice(0, -unit.length) : used} / ${total}`,
      title: t("devices.inventory.memoryTitle", { used, total }),
    });
  }
  if (
    stats.diskTotalBytes != null &&
    stats.diskTotalBytes > 0 &&
    stats.diskAvailableBytes != null
  ) {
    const available = formatResourceBytes(stats.diskAvailableBytes);
    const total = formatResourceBytes(stats.diskTotalBytes);
    resources.push({
      name: "disk",
      ...level((1 - stats.diskAvailableBytes / stats.diskTotalBytes) * 100),
      label: t("devices.inventory.diskFact"),
      value: t("devices.inventory.diskLabel", { available }),
      title: t("devices.inventory.diskTitle", { available, total }),
    });
  }
  return resources;
}

function level(percent: number, warn = 80, danger = 90): Pick<HostResource, "percent" | "tone"> {
  return {
    percent: Math.min(100, Math.max(0, percent)),
    tone: percent < warn ? "ok" : percent < danger ? "warn" : "danger",
  };
}

export type WorkerCapacity = {
  label: string;
  /** Null for a host that runs commands without reporting slots. `used` is null when unknown. */
  slots: { total: number; used: number | null; tone: "stale" | "warn" | "accent" } | null;
};

export function workerCapacity(params: {
  workerSlots?: { available: number; total: number };
  capabilities?: readonly string[];
  commands?: readonly string[];
  unavailable: boolean;
}): WorkerCapacity | null {
  const { workerSlots, unavailable } = params;
  if (workerSlots) {
    const { available, total } = workerSlots;
    const used = unavailable ? null : total - available;
    return {
      label:
        used === null
          ? t("capacityMeter.unavailable")
          : t("capacityMeter.workerSlots", { used: String(used), total: String(total) }),
      slots: { total, used, tone: unavailable ? "stale" : available === 0 ? "warn" : "accent" },
    };
  }
  const execHost =
    params.capabilities?.some(
      (capability) =>
        capability === "codex.exec-server" || capability === "codex.exec-server.stdio.v1",
    ) || params.commands?.includes("codex.exec-server.stdio.v1");
  return execHost ? { label: t("capacityMeter.execHost"), slots: null } : null;
}
