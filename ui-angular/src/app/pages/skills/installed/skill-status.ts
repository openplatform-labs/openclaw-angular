import type { SkillStatusEntry } from "@ui/api/types.ts";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  computeSkillMissing,
  computeSkillReasons,
  isSkillAvailable,
} from "@ui/lib/skills-shared.ts";
import { clawhubVerdictKey, type ClawHubSkillSecurityVerdict } from "@ui/lib/skills/index.ts";

registerEnglishCatalog(registerSkillsBrowserEnglish);
registerEnglishCatalog(registerSkillLibraryEnglish);

export type SkillVerdict = ClawHubSkillSecurityVerdict | null;
/** A skill of a library is only on or off. */
export type SkillStateSource = SkillStatusEntry | { disabled: boolean };

export type SkillState = {
  tone: "danger" | "warn" | "muted" | "ok";
  label: string;
  /** The label and every reason for it. */
  tooltip: string;
};

/** How ClawHub names the installed skill, or null for a skill from elsewhere. */
export function installedReference(skill: SkillStatusEntry): string | null {
  const link = skill.clawhub;
  if (!link?.valid) {
    return null;
  }
  return link.requestedReference ?? (link.ownerHandle ? `@${link.ownerHandle}/${link.slug}` : null);
}

export function linkedOwner(skill: SkillStatusEntry): string | null {
  const link = skill.clawhub;
  return link?.valid && link.ownerHandle ? `@${link.ownerHandle}` : null;
}

export function verdictForSkill(
  skill: SkillStatusEntry,
  verdicts: Record<string, ClawHubSkillSecurityVerdict>,
): SkillVerdict {
  const link = skill.clawhub;
  if (!link?.valid) {
    return null;
  }
  const { registry, slug, ownerHandle, installedVersion: version } = link;
  return verdicts[clawhubVerdictKey({ registry, slug, ownerHandle, version })] ?? null;
}

function isEntry(skill: SkillStateSource): skill is SkillStatusEntry {
  return "eligible" in skill;
}

export function skillState(skill: SkillStateSource, verdict: SkillVerdict): SkillState {
  const entry = isEntry(skill) ? skill : null;
  const invalid = entry?.clawhub?.status === "invalid" ? entry.clawhub.reason : null;
  const available = entry ? isSkillAvailable(entry) : !skill.disabled;
  const missingFiles = Boolean(entry?.missingFiles);
  // A verdict that contradicts itself counts as a warning.
  const flagged = verdict !== null && (!verdict.ok || verdict.decision !== "pass");
  const blocked = flagged && verdict.securityStatus === "malicious";

  const state = (): Pick<SkillState, "tone" | "label"> => {
    if (skill.disabled) {
      return { tone: "muted", label: t("skillsPage.tabs.disabled") };
    }
    if (!available) {
      return { tone: "warn", label: t("skillsPage.tabs.needsSetup") };
    }
    if (missingFiles) {
      return { tone: "warn", label: t("skillsPage.missingFiles") };
    }
    return { tone: "ok", label: t(entry ? "skillsPage.tabs.ready" : "skillsPage.enabled") };
  };
  const { tone, label } = flagged
    ? {
        tone: blocked || invalid ? ("danger" as const) : ("warn" as const),
        label: t(blocked ? "skillsPage.verdict.blocked" : "skillsPage.verdict.review"),
      }
    : invalid
      ? { tone: "danger" as const, label: t("skillsPage.invalidLink") }
      : state();
  const details = entry
    ? [...computeSkillReasons(entry), ...computeSkillMissing(entry)]
    : [t("skillDiscovery.libraryStatus")];
  return {
    tone,
    label,
    tooltip: [label, invalid, ...(flagged ? (verdict.reasons ?? []) : []), ...details]
      .filter(Boolean)
      .join(" · "),
  };
}

/** What ClawHub says about the security of an installed version. */
export function verdictStatus(
  verdict: SkillVerdict,
  loading: boolean,
): { label: string; kind: "ok" | "warn" | "muted" } {
  if (!verdict) {
    return loading
      ? { label: t("skillsPage.refreshing"), kind: "muted" }
      : { label: t("skillsPage.verdict.unavailable"), kind: "warn" };
  }
  const status = verdict.securityStatus?.trim() || null;
  if (verdict.ok && verdict.decision === "pass") {
    return {
      label: status === null || status === "clean" ? t("skillsPage.verdict.clean") : status,
      kind: "ok",
    };
  }
  switch (status) {
    case "pending":
    case "not-run":
      return { label: t("skillsPage.verdict.pending"), kind: "muted" };
    case "malicious":
      return { label: t("skillsPage.verdict.blocked"), kind: "warn" };
    case "suspicious":
      return { label: t("skillsPage.verdict.review"), kind: "warn" };
    default:
      return { label: t("skillsPage.verdict.unavailable"), kind: "warn" };
  }
}
