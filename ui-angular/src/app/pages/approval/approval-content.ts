import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type {
  ApprovalDecision,
  ApprovalPresentation,
  ApprovalSnapshot,
} from "@openclaw/gateway-protocol/approval-result-validators";
import {
  escapeApprovalReviewJson,
  escapeApprovalReviewText,
} from "@openclaw-src/infra/exec-approval-text-sanitize.ts";
import { approvalHostLabel, summarizeApprovalScopeLabel } from "@ui/app/approval-presentation.ts";
import { formatDateTimeMs } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../../shared/ui/button";
import type { ApprovalPageOwner } from "./approval-page-state";
import {
  approvalStatusLabel,
  approvalTitle,
  decisionLabel,
  outcomeDescription,
  severityLabel,
} from "./approval-texts";

type Chip = { readonly kind: "plugin" | "tool" | "agent"; readonly value: string };

function chipsOf(presentation: ApprovalPresentation): Chip[] {
  const plugin = presentation.kind === "plugin" ? presentation : null;
  const chips = [
    { kind: "plugin", value: plugin?.pluginId },
    { kind: "tool", value: plugin?.toolName },
    { kind: "agent", value: presentation.agentId },
  ] as const;
  return chips.flatMap(({ kind, value }) => {
    const text = value?.trim();
    return text ? [{ kind, value: text }] : [];
  });
}

/**
 * One request for approval, what it would do and its decisions, or what became of it. The buttons
 * are native: the document opens from a link, mostly on a phone, and is there to be decided.
 */
@Component({
  selector: "app-approval-content",
  imports: [Button, TranslatePipe],
  templateUrl: "./approval-content.html",
  styleUrl: "./styles/approval-content.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalContent {
  readonly approval = input.required<ApprovalSnapshot>();
  readonly page = input.required<ApprovalPageOwner>();

  protected readonly pending = computed(() => this.approval().status === "pending");
  protected readonly statusLabel = computed(() =>
    approvalStatusLabel(this.approval(), this.page().state().resolutionOrigin),
  );
  protected readonly title = computed(() =>
    approvalTitle(this.approval(), this.page().state().resolutionOrigin),
  );
  protected readonly severity = computed(() => {
    const { status, presentation } = this.approval();
    return status === "pending" && presentation.kind === "plugin"
      ? severityLabel(presentation)
      : null;
  });
  protected readonly chips = computed(() => chipsOf(this.approval().presentation));
  protected readonly description = computed(() => {
    const page = this.page();
    if (!this.pending()) {
      return outcomeDescription(this.approval(), page.state().resolutionOrigin);
    }
    if (page.state().canDecide === false) {
      return t("approvalPage.creatorOnlyDecision");
    }
    return t(page.canDecide() ? "approvalPage.pendingDescription" : "execApproval.reviewOnly");
  });

  protected readonly scope = computed(() => {
    const { presentation } = this.approval();
    return presentation.kind !== "system-agent" && presentation.scope
      ? summarizeApprovalScopeLabel(presentation.scope)
      : null;
  });
  protected readonly meta = computed(() => {
    const { presentation } = this.approval();
    if (presentation.kind !== "exec") {
      return [];
    }
    const rows = [
      { label: t("execApproval.labels.host"), value: approvalHostLabel(presentation.host) },
      { label: t("approvalPage.nodeLabel"), value: presentation.nodeId },
    ];
    return rows.flatMap(({ label, value }) => (value ? [{ label, value }] : []));
  });
  protected readonly systemAgentEvidence = computed(() => {
    const evidence = this.page().state().systemAgentEvidence;
    return evidence === null ? null : escapeApprovalReviewJson(evidence);
  });
  protected readonly pluginEvidence = computed(() => {
    const evidence = this.page().state().pluginReviewEvidence;
    return evidence === null ? null : escapeApprovalReviewText(evidence);
  });
  /** When the request expires, or when it was over. */
  protected readonly time = computed(() => {
    const approval = this.approval();
    const at = approval.status === "pending" ? approval.expiresAtMs : approval.resolvedAtMs;
    return {
      iso: new Date(at).toISOString(),
      text: formatDateTimeMs(at, { dateStyle: "medium", timeStyle: "short" }),
    };
  });

  protected readonly decisions = computed(() => {
    const page = this.page();
    const { presentation } = this.approval();
    const deciding = page.state().resolvingDecision;
    return presentation.allowedDecisions.map((decision) => {
      const label = decisionLabel(decision, presentation);
      const busy = deciding === decision;
      return {
        decision,
        busy,
        label: busy ? t("approvalPage.resolvingDecision", { decision: label }) : label,
        disabled: !busy && !page.isAvailable(decision),
      };
    });
  });

  protected decide(decision: ApprovalDecision): void {
    void this.page().resolve(decision);
  }
}
