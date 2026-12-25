import type {
  SkillsWorkshopListResult,
  SkillsWorkshopReadResult,
  SkillWorkshopChange,
  SkillWorkshopSkillSummary,
} from "@openclaw/gateway-protocol";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { WorkshopSnapshot } from "@ui/pages/skill-workshop/api.ts";
import type { SkillWorkshopMode } from "@ui/pages/skill-workshop/mode.ts";

registerEnglishCatalog(registerSkillWorkshopEnglish);

export type WorkshopStartView = "drafts" | "history" | "skills";
export type WorkshopFilter = "active" | "archived";
export type WorkshopSort = "uses" | "recent" | "name";
export type WorkshopTab = "instructions" | "files" | "history";

/** A file of a skill, of one of its saved versions, or of a draft. */
export type WorkshopTarget = {
  readonly name: string;
  readonly filePath: string;
  readonly versionId?: string;
  readonly draftId?: string;
};

/** What is open. Without `result` and `error` it is still being read. */
export type WorkshopViewer = {
  readonly target: WorkshopTarget;
  readonly result?: SkillsWorkshopReadResult;
  /** The text of today, to compare a version or a draft with. */
  readonly current?: string;
  readonly error?: unknown;
};

/** A skill that is on its way into the archive or back. */
export type WorkshopMove = { readonly name: string; readonly destination: WorkshopFilter };

export type ArchivedSkill = SkillsWorkshopListResult["archived"][number];
export type SkillEntry = SkillWorkshopSkillSummary | ArchivedSkill;
export type WorkshopLibrary = Readonly<Record<WorkshopFilter, readonly SkillEntry[]>>;

const DAY_MS = 24 * 60 * 60_000;
const UNUSED_NOTICE_DAYS = 14;
export const UNUSED_ARCHIVE_DAYS = 30;

export function isArchivedSkill(skill: SkillEntry): skill is ArchivedSkill {
  return "versions" in skill;
}

/** The newest change of each skill, from a feed with the newest first. */
function latestChanges(
  changes: readonly SkillWorkshopChange[],
): ReadonlyMap<string, SkillWorkshopChange> {
  const latest = new Map<string, SkillWorkshopChange>();
  for (const change of changes) {
    if (!latest.has(change.skillName)) {
      latest.set(change.skillName, change);
    }
  }
  return latest;
}

function lastActivityMs(skill: SkillWorkshopSkillSummary, change?: SkillWorkshopChange): number {
  return Math.max(skill.updatedAtMs, skill.lastUsedAtMs ?? 0, change?.createdAtMs ?? 0);
}

/** Days without use, once they are enough to mention where the agent cleans up by itself. */
export function unusedDays(
  skill: SkillWorkshopSkillSummary,
  change: SkillWorkshopChange | undefined,
  mode: SkillWorkshopMode | null,
): number | null {
  if (mode !== "auto") {
    return null;
  }
  const days = Math.floor((Date.now() - lastActivityMs(skill, change)) / DAY_MS);
  return days >= UNUSED_NOTICE_DAYS ? days : null;
}

export function usesLabel(count: number | undefined): string {
  if (!count) {
    return t("skillWorkshop.skills.noUses");
  }
  return count === 1
    ? t("skillWorkshop.skills.usesOne")
    : t("skillWorkshop.skills.uses", { count: String(count) });
}

export function moveLabel(destination: WorkshopFilter): string {
  return t(
    destination === "archived"
      ? "skillWorkshop.viewer.archiving"
      : "skillWorkshop.viewer.restoring",
  );
}

/** Who did what: "Background review updated". */
export function changeLabel({ actor, action }: SkillWorkshopChange): string {
  const who = t(`skillWorkshop.changes.actors.${actor}`);
  return `${who} ${t(`skillWorkshop.changes.actions.${action}`)}`;
}

function sortedSkills(
  skills: readonly SkillWorkshopSkillSummary[],
  changes: readonly SkillWorkshopChange[],
  sort: WorkshopSort,
): SkillWorkshopSkillSummary[] {
  const latest = latestChanges(changes);
  const recent = (skill: SkillWorkshopSkillSummary) =>
    lastActivityMs(skill, latest.get(skill.name));
  return skills.toSorted((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name)
      : sort === "recent"
        ? recent(b) - recent(a)
        : (b.useCount ?? 0) - (a.useCount ?? 0) ||
          recent(b) - recent(a) ||
          a.name.localeCompare(b.name),
  );
}

function archivedSkills(list: SkillsWorkshopListResult): ArchivedSkill[] {
  return list.archived
    .filter((skill) => !skill.live && skill.versions.length > 0)
    .toSorted((a, b) => (b.versions[0]?.createdAtMs ?? 0) - (a.versions[0]?.createdAtMs ?? 0));
}

/** The skills in both lists. One that moves is shown where it goes, before the gateway answers. */
export function workshopLibrary(
  { list, changes }: WorkshopSnapshot,
  sort: WorkshopSort,
  move: WorkshopMove | null,
): WorkshopLibrary {
  const active: SkillEntry[] = sortedSkills(list.skills, changes, sort);
  const archived: SkillEntry[] = archivedSkills(list);
  if (move) {
    const [source, target] =
      move.destination === "archived" ? [active, archived] : [archived, active];
    const index = source.findIndex((entry) => entry.name === move.name);
    const entry = source[index];
    if (entry) {
      source.splice(index, 1);
      if (move.destination === "active" && sort === "uses") {
        target.push(entry);
      } else {
        target.unshift(entry);
      }
      if (move.destination === "active" && sort === "name") {
        target.sort((a, b) => a.name.localeCompare(b.name));
      }
    }
  }
  return { active, archived };
}

/** The last change of each skill that can still be opened. */
export function workshopHistory({ list, changes }: WorkshopSnapshot): SkillWorkshopChange[] {
  return [...latestChanges(changes).values()]
    .filter(
      (change) =>
        list.skills.some((skill) => skill.name === change.skillName) ||
        list.archived.some((skill) => skill.name === change.skillName && skill.versions.length > 0),
    )
    .toSorted((a, b) => b.createdAtMs - a.createdAtMs);
}

/** The view that needs the person first. */
export function defaultStartView(snapshot: WorkshopSnapshot): WorkshopStartView {
  if ((snapshot.list.drafts?.length ?? 0) > 0) {
    return "drafts";
  }
  return workshopHistory(snapshot).length > 0 || snapshot.list.skills.length === 0
    ? "history"
    : "skills";
}

export type HistoryGroup = {
  readonly key: "today" | "thisWeek" | "earlier";
  readonly changes: readonly SkillWorkshopChange[];
};

export function groupHistory(changes: readonly SkillWorkshopChange[]): HistoryGroup[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const today = start.getTime();
  start.setDate(start.getDate() - 6);
  const week = start.getTime();
  const within = (from: number, to: number) =>
    changes.filter(({ createdAtMs }) => createdAtMs >= from && createdAtMs < to);
  const groups: HistoryGroup[] = [
    { key: "today", changes: within(today, Infinity) },
    { key: "thisWeek", changes: within(week, today) },
    { key: "earlier", changes: within(-Infinity, week) },
  ];
  return groups.filter((group) => group.changes.length > 0);
}

export type FileGroup = {
  /** Empty for the folder of the skill itself. */
  readonly folder: string;
  readonly files: readonly { readonly path: string; readonly name: string }[];
};

export function fileGroups(files: readonly string[]): FileGroup[] {
  const groups = Map.groupBy(files, (file) => file.slice(0, Math.max(0, file.lastIndexOf("/"))));
  return [...groups].map(([folder, paths]) => ({
    folder,
    files: paths.map((path) => ({ path, name: folder ? path.slice(folder.length + 1) : path })),
  }));
}
