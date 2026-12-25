import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { groupSkills, type SkillGroup } from "@ui/lib/skills-grouping.ts";
import { isSkillAvailable } from "@ui/lib/skills-shared.ts";
import type { SkillsStatusFilter } from "../state/skills-page-state";

const FILTERS: readonly { value: SkillsStatusFilter; label: string }[] = [
  { value: "all", label: "skillsPage.tabs.all" },
  { value: "ready", label: "skillsPage.tabs.ready" },
  { value: "needs-setup", label: "skillsPage.tabs.needsSetup" },
  { value: "disabled", label: "skillsPage.tabs.disabled" },
  { value: "missing-files", label: "skillsPage.missingFiles" },
];

function statusOf(skill: SkillStatusEntry): Exclude<SkillsStatusFilter, "all"> {
  if (skill.disabled) {
    return "disabled";
  }
  if (!isSkillAvailable(skill)) {
    return "needs-setup";
  }
  return skill.missingFiles ? "missing-files" : "ready";
}

/** The states to filter by, with the number of skills once these are known. */
export function statusFilters(
  skills: readonly SkillStatusEntry[],
  counted: boolean,
): { value: SkillsStatusFilter; label: string }[] {
  const counts = new Map<SkillsStatusFilter, number>([["all", skills.length]]);
  for (const skill of skills) {
    const status = statusOf(skill);
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return FILTERS.map(({ value, label }) => ({
    value,
    label: counted ? `${t(label)} ${counts.get(value) ?? 0}` : t(label),
  }));
}

export function filterSkills(
  skills: readonly SkillStatusEntry[],
  filter: { status: SkillsStatusFilter; text: string },
): readonly SkillStatusEntry[] {
  const fold = (text: string) => normalizeLowercaseStringOrEmpty(text).normalize("NFC");
  const text = fold(filter.text);
  return skills.filter(
    (skill) =>
      (filter.status === "all" || statusOf(skill) === filter.status) &&
      (!text || fold(`${skill.name} ${skill.description} ${skill.source}`).includes(text)),
  );
}

export type ShownSkillGroup = Pick<SkillGroup, "id" | "label" | "skills"> & { total: number };

/** The groups by source, with the first `limit` skills. The others are on their way. */
export function shownSkillGroups(
  skills: readonly SkillStatusEntry[],
  limit: number,
): ShownSkillGroup[] {
  // Read here, because groupSkills() does not follow a change of the language.
  t("skillGroups.other");
  let remaining = limit;
  return groupSkills([...skills]).flatMap((group) => {
    const shown = group.skills.slice(0, Math.max(0, remaining));
    remaining -= shown.length;
    return shown.length > 0 ? [{ ...group, skills: shown, total: group.skills.length }] : [];
  });
}
