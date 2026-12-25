import type { WorktreeRecord } from "@openclaw/gateway-protocol";
import { formatCompactMs, formatRelativeTimestamp } from "@ui/lib/format.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { shortestSuffixLabels } from "@ui/lib/shortest-suffix-labels.ts";
import { cleanupReason } from "@ui/pages/worktrees/worktrees-model.ts";

export type WorktreeRepository = { value: string; label: string; description: string };

export type WorktreeGroup = {
  id: "active" | "restorable";
  label: string;
  rows: readonly WorktreeRecord[];
};

export type WorktreeActivity =
  | { kind: "active"; text: string }
  | { kind: "retrying"; text: string }
  | { kind: "stopped"; text: string; reason: string };

export function worktreeRepositories(records: readonly WorktreeRecord[]): WorktreeRepository[] {
  return Array.from(new Set(records.map((record) => record.repoRoot)), (value) => ({
    value,
    label: pathDisplayName(value),
    description: value,
  }));
}

/** The shortest path suffix that tells the repositories apart, or the full path. */
export function worktreeRepositoryLabels(
  repositories: readonly WorktreeRepository[],
): ReadonlyMap<string, string> {
  const segments = new Map(
    repositories.map(({ value }) => [value, value.split(/[\\/]+/u).filter(Boolean)] as const),
  );
  return shortestSuffixLabels(segments, (root, parts, depth) =>
    depth === undefined ? root : parts.slice(-depth).join("/"),
  );
}

export function worktreeGroups(records: readonly WorktreeRecord[]): WorktreeGroup[] {
  const groups: WorktreeGroup[] = [
    {
      id: "active",
      label: t("common.active"),
      rows: records.filter((record) => !record.removedAt),
    },
    {
      id: "restorable",
      label: t("worktrees.restorable"),
      rows: records.filter((record) => record.removedAt),
    },
  ];
  return groups.filter((group) => group.rows.length > 0);
}

export function worktreeActivity(record: WorktreeRecord): WorktreeActivity {
  const { cleanup } = record;
  if (!cleanup) {
    return {
      kind: "active",
      text: formatRelativeTimestamp(record.lastActiveAt, { suffix: false }),
    };
  }
  return cleanup.state === "preserved"
    ? {
        kind: "stopped",
        text: t("worktrees.cleanupStopped"),
        reason: cleanupReason(cleanup.reason),
      }
    : {
        kind: "retrying",
        text: t("worktrees.willRetryAfter", { time: formatCompactMs(cleanup.nextAttemptAt) }),
      };
}
