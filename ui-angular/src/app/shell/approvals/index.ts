/**
 * Requests for approval (SH-S32). Import the single files lazily where the bundle matters, for
 * example `import("../approvals/exec-approval-card")`.
 */
export { ApprovalAgentAvatar, createApprovalAgentLabel } from "./approval-agent";
export {
  ApprovalCountdown,
  approvalRemainingLabel,
  createApprovalTime,
} from "./approval-countdown";
export { createApprovalDecisionPresentation } from "./approval-decision-presentation";
export {
  approvalDecisionLabel,
  approvalTitle,
  needsReviewPage,
  resolveApprovalDecisions,
} from "./approval-decisions";
export {
  type ApprovalDecisionHandler,
  ExecApprovalCard,
  type ExecApprovalCardProps,
} from "./exec-approval-card";
export { ApprovalTurnLabel } from "./exec-approval-content";
export { ExecApproval, type ExecApprovalProps } from "./exec-approval";
export { ExecApprovalElement, type ExecApprovalFocusOrigin } from "./exec-approval.element";
export { PluginApprovalArguments } from "./plugin-approval-arguments";
export { ShellApprovals } from "./shell-approvals";
export { type SidebarApprovalDecision, SidebarApprovalRow } from "./sidebar-approval-row";
export {
  SidebarAttentionFocus,
  SidebarAttentionFocusTarget,
  type SidebarAttentionFocusKind,
} from "./sidebar-attention-focus";
