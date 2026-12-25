import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import { grantsForSession } from "@ui/app/approval-presentation.ts";
import type { ExecApprovalDecision, ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerApprovalsEnglish);

const DEFAULT_DECISIONS: readonly ExecApprovalDecision[] = ["allow-once", "allow-always", "deny"];
/** The dismissing button first and the confirming one last, as in every dialog. */
const DIALOG_ORDER: readonly ExecApprovalDecision[] = ["deny", "allow-always", "allow-once"];

/** What the gateway accepts for this request. */
export function resolveApprovalDecisions(
  approval: ExecApprovalRequest,
): readonly ExecApprovalDecision[] {
  if (approval.request.allowedDecisions?.length) {
    return approval.request.allowedDecisions;
  }
  return approval.kind === "exec" && approval.request.ask === "always"
    ? ["allow-once", "deny"]
    : DEFAULT_DECISIONS;
}

export function approvalCardDecisions(
  approval: ExecApprovalRequest,
  variant: "inline" | "modal",
): readonly ExecApprovalDecision[] {
  const allowed = resolveApprovalDecisions(approval);
  return variant === "modal" || approval.kind === "exec"
    ? DIALOG_ORDER.filter((decision) => allowed.includes(decision))
    : allowed;
}

export function approvalTitle(approval: ExecApprovalRequest): string {
  return approval.kind === "exec"
    ? (approval.request.streamProposal?.name ?? t("execApproval.execApprovalNeeded"))
    : (approval.pluginTitle ?? t("execApproval.pluginApprovalNeeded"));
}

/** A change to the system is granted on its own page, which shows the complete change. */
export function needsReviewPage(
  approval: ExecApprovalRequest,
  decision: ExecApprovalDecision,
): boolean {
  return approval.kind === "system-agent" && decision !== "deny";
}

export function approvalDecisionLabel(
  decision: ExecApprovalDecision,
  approval: ExecApprovalRequest,
): string {
  if (needsReviewPage(approval, decision)) {
    return t("execApproval.reviewChange");
  }
  const proposal = approval.kind === "exec" ? approval.request.streamProposal : undefined;
  if (proposal && decision !== "allow-always") {
    if (decision === "deny") {
      return t("execApproval.cancelWatcher");
    }
    return t(
      proposal.operation === "add" ? "execApproval.startWatcher" : "execApproval.saveWatcher",
    );
  }
  if (approval.kind === "plugin" && Array.isArray(approval.pluginActions)) {
    for (const action of approval.pluginActions) {
      if (isRecord(action) && action.kind === "decision" && action.decision === decision) {
        const label = normalizeOptionalString(action.label);
        if (label) {
          return label;
        }
      }
    }
  }
  switch (decision) {
    case "allow-once":
      return t("execApproval.allowOnce");
    case "deny":
      return t("execApproval.deny");
    case "allow-always":
      return alwaysAllowLabel(approval);
  }
}

function alwaysAllowLabel({ kind, request: { scope } }: ExecApprovalRequest): string {
  if (grantsForSession(scope)) {
    return t("execApproval.allowForSession");
  }
  const days =
    kind === "exec" && scope?.kind === "standing-grant" ? scope.expiresInDays : undefined;
  return days === undefined
    ? t("execApproval.alwaysAllow")
    : t(days === 1 ? "execApproval.alwaysAllowForDay" : "execApproval.alwaysAllowForDays", {
        days: String(days),
      });
}
