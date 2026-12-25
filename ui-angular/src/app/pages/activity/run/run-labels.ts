import type {
  AuditRunInspectResult,
  DecisionReceiptDisplayV1,
} from "@openclaw/gateway-protocol/schema/audit-run";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerActivityEnglish);

export type EvidenceState = "present" | "absent" | "unknown" | "unsupported";
export type CoverageState = AuditRunInspectResult["coverage"]["state"];
type DecisionOutcome = DecisionReceiptDisplayV1["decision"]["outcome"];

/** A line of a list of facts. `ref` is a name from the record, shown as it is. */
export type RunValue = {
  readonly label: string;
  readonly value: string | number;
  readonly ref?: "text" | "mono";
  readonly href?: string;
};

export type TagTone = "green" | "red" | "warm-gray" | "gray";

function coverageKey(state: CoverageState): string {
  return `activity.runInspector.coverage.${state === "attribution-only" ? "attributionOnly" : state}`;
}

export function coverageLabel(state: CoverageState): string {
  return t(`${coverageKey(state)}.label`);
}

export function coverageDescription(state: CoverageState): string {
  return t(`${coverageKey(state)}.description`);
}

export function outcomeLabel(outcome: DecisionOutcome): string {
  return t(
    `activity.runInspector.decisions.outcomes.${outcome === "not-applicable" ? "notApplicable" : outcome}`,
  );
}

/** Says at a glance whether something is proven, refused or not known. The label says it in words. */
export function evidenceTone(state: EvidenceState | CoverageState | DecisionOutcome): TagTone {
  switch (state) {
    case "allowed":
    case "enforced":
      return "green";
    case "denied":
      return "red";
    case "absent":
    case "unattributed":
    case "unknown":
    case "unsupported":
      return "warm-gray";
    default:
      return "gray";
  }
}
