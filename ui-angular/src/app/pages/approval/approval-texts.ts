import type {
  ApprovalDecision,
  ApprovalPresentation,
  ApprovalSnapshot,
} from "@openclaw/gateway-protocol/approval-result-validators";
import { grantsForSession } from "@ui/app/approval-presentation.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerPluginConsentEnglish } from "@ui/i18n/locales/en-plugin-consent.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerApprovalsEnglish);
registerEnglishCatalog(registerPluginConsentEnglish);

/** Who recorded the decision: this page, someone else while it was open, or someone before. */
export type ResolutionOrigin = "here" | "elsewhere" | "observed";

export type ApprovalSeverity = "info" | "warning" | "danger";

export function approvalSeverity(presentation?: ApprovalPresentation): ApprovalSeverity {
  if (presentation?.kind === "exec") {
    return "warning";
  }
  const raw = presentation?.kind === "plugin" ? presentation.severity?.trim().toLowerCase() : null;
  switch (raw) {
    case "warning":
    case "warn":
      return "warning";
    case "danger":
    case "critical":
    case "error":
      return "danger";
    default:
      return "info";
  }
}

const SEVERITY_LABELS = {
  info: "pluginConsent.installPolicy.severity.info",
  warning: "pluginConsent.installPolicy.severity.warn",
  danger: "pluginConsent.installPolicy.severity.critical",
} as const;

export function severityLabel(presentation: ApprovalPresentation): string {
  return t(SEVERITY_LABELS[approvalSeverity(presentation)]);
}

const forSession = (presentation: ApprovalPresentation) =>
  presentation.kind !== "system-agent" && grantsForSession(presentation.scope);

export function decisionLabel(
  decision: ApprovalDecision,
  presentation: ApprovalPresentation,
): string {
  const proposal = presentation.kind === "exec" ? presentation.streamProposal : undefined;
  switch (decision) {
    case "allow-always":
      return t(
        forSession(presentation) ? "execApproval.allowForSession" : "execApproval.alwaysAllow",
      );
    case "deny":
      return t(proposal ? "execApproval.cancelWatcher" : "execApproval.deny");
    case "allow-once":
      if (proposal) {
        return t(
          proposal.operation === "add" ? "execApproval.startWatcher" : "execApproval.saveWatcher",
        );
      }
      return t("execApproval.allowOnce");
  }
}

const decidedElsewhere = ({ status }: ApprovalSnapshot, origin: ResolutionOrigin) =>
  origin === "elsewhere" && (status === "allowed" || status === "denied");

/** The state of the request, or what became of it. */
export function approvalStatusLabel(approval: ApprovalSnapshot, origin: ResolutionOrigin): string {
  if (decidedElsewhere(approval, origin)) {
    return t("approvalPage.resolvedElsewhere");
  }
  switch (approval.status) {
    case "allowed":
      return t(origin === "here" ? "approvalPage.approvedHere" : "approvalPage.approved");
    case "denied":
      return t(origin === "here" ? "approvalPage.deniedHere" : "approvalPage.denied");
    case "expired":
      return t("approvalPage.expired");
    case "cancelled":
      return t("approvalPage.cancelled");
    case "pending":
      return t("approvalPage.pending");
  }
}

export function approvalTitle(approval: ApprovalSnapshot, origin: ResolutionOrigin): string {
  const { status, presentation } = approval;
  if (status !== "pending") {
    return approvalStatusLabel(approval, origin);
  }
  if (presentation.kind === "exec" && presentation.streamProposal) {
    const { name, operation } = presentation.streamProposal;
    return t(
      operation === "add" ? "approvalPage.watcherTitle" : "approvalPage.watcherChangeTitle",
      { name },
    );
  }
  return presentation.kind === "plugin" ? presentation.title : t("approvalPage.execTitle");
}

/** What a request that is over means for the operation. */
export function outcomeDescription(approval: ApprovalSnapshot, origin: ResolutionOrigin): string {
  const { status, presentation } = approval;
  const elsewhere = decidedElsewhere(approval, origin)
    ? t("approvalPage.resolvedElsewhereDescription")
    : null;
  if (presentation.kind === "exec" && presentation.streamProposal) {
    const outcome = t(
      status === "allowed"
        ? "approvalPage.watcherAllowed"
        : presentation.streamProposal.operation === "add"
          ? "approvalPage.watcherNotCreated"
          : "approvalPage.watcherNotChanged",
    );
    return elsewhere ? `${elsewhere} ${outcome}` : outcome;
  }
  if (elsewhere) {
    return elsewhere;
  }
  switch (approval.status) {
    case "allowed":
      if (approval.decision !== "allow-always") {
        return t("approvalPage.allowedOnceDescription");
      }
      return t(
        forSession(presentation)
          ? "approvalPage.allowedForSessionDescription"
          : "approvalPage.allowedAlwaysDescription",
      );
    case "denied":
      return t("approvalPage.deniedDescription");
    case "expired":
      return t("approvalPage.expiredDescription");
    case "cancelled":
      return t("approvalPage.cancelledDescription");
    case "pending":
      return t("approvalPage.pendingDescription");
  }
}
