import { t } from "@ui/lib/reactive/i18n.ts";
import type { SplitText } from "../../../shared/ui/middle-truncated";
import type { SkillSecurityTone } from "../installed/skill-page-parts";

const TONES: readonly [pattern: RegExp, tone: SkillSecurityTone, label: string][] = [
  [/^(?:clean|pass|safe|benign)$/iu, "pass", "skillsPage.verdict.clean"],
  [/^(?:suspicious|warning|review)$/iu, "warning", "skillsPage.verdict.review"],
  [/^(?:malicious|blocked|fail)$/iu, "danger", "skillsPage.verdict.blocked"],
  [/^(?:pending|not-run)$/iu, "unknown", "skillsPage.verdict.pending"],
];

/** The result of the scan of ClawHub. A word that is not known is shown as it is. */
export function registrySecurity(status: string): { tone: SkillSecurityTone; label: string } {
  const known = TONES.find(([pattern]) => pattern.test(status));
  return known ? { tone: known[1], label: t(known[2]) } : { tone: "unknown", label: status };
}

/** Keeps about the last twelve characters, from the start of a word where there is one. */
export function splitRegistryName(value: string): SplitText {
  const end = Math.max(0, value.length - 12);
  const boundary = Math.max(value.lastIndexOf("-", end), value.lastIndexOf(" ", end));
  const cut = boundary >= Math.max(0, end - 6) ? boundary + 1 : end;
  return { head: value.slice(0, cut), tail: value.slice(cut) };
}
