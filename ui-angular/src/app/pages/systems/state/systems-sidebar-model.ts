import { t } from "@ui/lib/reactive/i18n.ts";
import type { SystemsInventoryRow } from "@ui/pages/systems/systems-data.ts";
import { busyPercent, isMachine, workerHostId } from "@ui/pages/systems/systems-fleet.ts";
import type { SystemsSortMode, SystemsStatusFilter } from "@ui/pages/systems/systems-state.ts";
import { systemMeasurements } from "@ui/pages/systems/systems-telemetry.ts";
import { isSshMachine, systemName, systemPlatform, systemStatus } from "./systems-labels";

export type SystemsSidebarRow = Readonly<{
  id: string;
  row: SystemsInventoryRow;
  name: string;
  /** Second line of the row, or null when there is nothing to add. */
  meta: string | null;
  description: string;
  status: SystemsInventoryRow["environment"]["status"];
  onDemand: boolean;
  busyPercent: number | undefined;
  selected: boolean;
}>;

export type SystemsSidebarWorkspace = Readonly<{ hostId: string; count: number; label: string }>;

export type SystemsSidebar = Readonly<{
  /** Online machines, or every machine when sorted by name. */
  machines: readonly SystemsSidebarRow[];
  /** Device folders, folded into one row per machine. */
  workspaces: readonly SystemsSidebarWorkspace[];
  workers: readonly SystemsSidebarRow[];
  offline: readonly SystemsSidebarRow[];
  /** The offline group comes before the machines. */
  offlineFirst: boolean;
  offlineOpen: boolean;
  summary: string;
  /** Text for an empty list; null when rows match. */
  empty: string | null;
}>;

export type SystemsSidebarQuery = Readonly<{
  query: string;
  sortMode: SystemsSortMode;
  statusFilter: SystemsStatusFilter;
  selectedId: string | null;
}>;

const searchKey = (value: string) => value.toLocaleLowerCase().normalize("NFC");

function shortId(id: string): string {
  const start = id.lastIndexOf(":") + 1;
  return id.slice(start, start + 6);
}

function filterRows(
  rows: readonly SystemsInventoryRow[],
  { sortMode, statusFilter }: SystemsSidebarQuery,
  needle: string,
): SystemsInventoryRow[] {
  const wanted = statusFilter === "online" ? "available" : "unavailable";
  return rows
    .filter(
      (row) =>
        (statusFilter === "all" || (!isSshMachine(row) && row.environment.status === wanted)) &&
        [
          systemName(row),
          row.environment.id,
          systemPlatform(row) ?? "",
          row.environment.platform ?? row.node?.platform ?? "",
        ].some((value) => searchKey(value).includes(needle)),
    )
    .toSorted((a, b) => {
      if (sortMode !== "name") {
        const first = sortMode === "online-first" ? "available" : "unavailable";
        const order =
          Number(b.environment.status === first) - Number(a.environment.status === first);
        if (order) {
          return order;
        }
      }
      return (
        systemName(a).localeCompare(systemName(b), undefined, {
          numeric: true,
          sensitivity: "base",
        }) || a.environment.id.localeCompare(b.environment.id)
      );
    });
}

export function buildSystemsSidebar(
  rows: readonly SystemsInventoryRow[],
  query: SystemsSidebarQuery,
): SystemsSidebar {
  const needle = searchKey(query.query.trim());
  const matches = filterRows(rows, query, needle);
  const describe = (row: SystemsInventoryRow): SystemsSidebarRow => {
    const { id, status, worker } = row.environment;
    const online = status === "available";
    const platform = systemPlatform(row);
    const statusLabel = systemStatus(row);
    return {
      id,
      row,
      name: systemName(row),
      meta: !online
        ? statusLabel
        : worker
          ? shortId(id)
          : [id === "gateway" ? t("systems.gateway") : null, platform]
              .filter(Boolean)
              .join(" · ") || null,
      description:
        platform && platform !== statusLabel ? `${statusLabel} · ${platform}` : statusLabel,
      status,
      onDemand: isSshMachine(row),
      busyPercent: online ? busyPercent(row) : undefined,
      selected: id === query.selectedId,
    };
  };
  // An available device folder folds into its machine when that machine is listed. Any other
  // worker keeps its own row and status.
  const foldedHost = (row: SystemsInventoryRow) => {
    const hostId = workerHostId(row);
    return hostId && row.environment.status === "available"
      ? rows.find((candidate) => candidate.environment.id === hostId)
      : undefined;
  };
  const folders = new Map<SystemsInventoryRow, number>();
  const workers: SystemsSidebarRow[] = [];
  for (const row of matches) {
    const host = foldedHost(row);
    if (host) {
      folders.set(host, (folders.get(host) ?? 0) + 1);
    } else if (!isMachine(row)) {
      workers.push(describe(row));
    }
  }

  const byName = query.sortMode === "name";
  const machines = matches.filter(isMachine);
  const isOnline = (row: SystemsInventoryRow) => row.environment.status === "available";
  const isGateway = (row: SystemsInventoryRow) => Number(row.environment.id === "gateway");
  const listed = byName
    ? machines
    : machines.filter(isOnline).toSorted((a, b) => isGateway(b) - isGateway(a));
  const offline = (byName ? [] : machines.filter((row) => !isOnline(row))).map(describe);
  const offlineFirst = query.sortMode === "offline-first";

  const online = rows.filter((row) => isMachine(row) && isOnline(row) && !isSshMachine(row));
  const cores = online.reduce((sum, row) => sum + (systemMeasurements(row)?.cpuCount ?? 0), 0);

  return {
    machines: listed.map(describe),
    workspaces: [...folders].map(([host, count]) => ({
      hostId: host.environment.id,
      count,
      label: t(count === 1 ? "systems.foldersOnOne" : "systems.foldersOn", {
        count: String(count),
        machine: systemName(host),
      }),
    })),
    workers,
    offline,
    offlineFirst,
    offlineOpen:
      offlineFirst || query.statusFilter === "offline" || offline.some((row) => row.selected),
    summary: t("systems.overviewMeta", { online: String(online.length), cores: String(cores) }),
    empty:
      matches.length > 0
        ? null
        : t(needle || query.statusFilter !== "all" ? "systems.noMatches" : "systems.empty"),
  };
}
