import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import type {
  ApprovalAllowDecision,
  ApprovalKind,
  ApprovalTerminalReason,
  TerminalApprovalSnapshot,
} from "@openclaw/gateway-protocol";
import { grantsForSession } from "@ui/app/approval-presentation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import {
  SettingsStatus,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";

type Status = TerminalApprovalSnapshot["status"];
type Detail = { readonly labelKey: string; readonly value: string; readonly mono?: boolean };

const KIND_LABELS = {
  exec: "approvalHistory.kinds.exec",
  plugin: "approvalHistory.kinds.plugin",
  "system-agent": "approvalHistory.kinds.systemAgent",
} satisfies Record<ApprovalKind, string>;

const STATUS_LABELS = {
  allowed: "approvalHistory.statuses.allowed",
  denied: "approvalHistory.statuses.denied",
  expired: "approvalHistory.statuses.expired",
  cancelled: "approvalHistory.statuses.cancelled",
} satisfies Record<Status, string>;

const STATUS_KINDS = {
  allowed: "ok",
  denied: "danger",
  expired: "muted",
  cancelled: "muted",
} satisfies Record<Status, SettingsStatusKind>;

const ALLOW_LABELS = {
  "allow-once": "approvalHistory.decisions.allowOnce",
  "allow-always": "approvalHistory.decisions.allowAlways",
} satisfies Record<ApprovalAllowDecision, string>;

const REASON_LABELS = {
  user: "approvalHistory.reasons.user",
  timeout: "approvalHistory.reasons.timeout",
  "malformed-verdict": "approvalHistory.reasons.malformedVerdict",
  "no-route": "approvalHistory.reasons.noRoute",
  "run-aborted": "approvalHistory.reasons.runAborted",
  "gateway-restart": "approvalHistory.reasons.gatewayRestart",
  "storage-corrupt": "approvalHistory.reasons.storageCorrupt",
} satisfies Record<ApprovalTerminalReason, string>;

/** One decided approval. A click shows who decided it, for whom and why. */
@Component({
  selector: "li[app-approval-history-row]",
  imports: [IconDirective, SettingsStatus, TranslatePipe],
  template: `
    <button
      type="button"
      class="approval-log__summary"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? detailsId() : null"
      (click)="toggle($event)"
    >
      <span class="approval-log__request">{{ request() }}</span>
      <span class="approval-log__meta">
        <app-settings-status [kind]="statusKind()">
          @if (allowed(); as decision) {
            <span class="approval-log__allowed">{{ statusLabel() | t }} · </span>{{ decision | t }}
          } @else {
            {{ statusLabel() | t }}
          }
        </app-settings-status>
        <time [title]="fullTime()">{{ time() }}</time>
      </span>
      <span class="approval-log__chevron"><svg [appIcon]="chevron"></svg></span>
    </button>
    @if (open()) {
      <div class="approval-log__details" [id]="detailsId()">
        <dl>
          @for (detail of details(); track detail.labelKey) {
            <div>
              <dt>{{ detail.labelKey | t }}</dt>
              <dd [class.mono]="detail.mono">{{ detail.value }}</dd>
            </div>
          }
        </dl>
      </div>
    }
  `,
  host: { class: "approval-log__row" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalHistoryRow {
  readonly item = input.required<TerminalApprovalSnapshot>();
  readonly time = input.required<string>();
  readonly fullTime = input.required<string>();

  protected readonly chevron = chevronRight;
  protected readonly open = signal(false);
  protected readonly detailsId = computed(() => `approval-log-details-${this.item().id}`);
  protected readonly statusKind = computed(() => STATUS_KINDS[this.item().status]);
  protected readonly statusLabel = computed(() => STATUS_LABELS[this.item().status]);

  protected readonly request = computed(() => {
    const { presentation } = this.item();
    const request = presentation.kind === "exec" ? presentation.commandText : presentation.title;
    return request || t("approvalHistory.unknown");
  });

  /** What was allowed, for an approval that was. */
  protected readonly allowed = computed(() => {
    const item = this.item();
    if (item.status !== "allowed") return null;
    const { decision, presentation } = item;
    return decision === "allow-always" &&
      presentation.kind !== "system-agent" &&
      grantsForSession(presentation.scope)
      ? "approvalHistory.decisions.allowForSession"
      : ALLOW_LABELS[decision];
  });

  protected readonly details = computed(() => {
    const { presentation, reason, resolver, source } = this.item();
    const details: (Omit<Detail, "value"> & { readonly value: string | null | undefined })[] = [
      { labelKey: "approvalHistory.fields.kind", value: t(KIND_LABELS[presentation.kind]) },
      { labelKey: "approvalHistory.fields.source", value: source?.agentId },
      { labelKey: "approvalHistory.fields.session", value: source?.sessionKey, mono: true },
      {
        labelKey: "approvalHistory.fields.resolver",
        value: resolver?.id ? `${resolver.id} (${resolver.kind})` : resolver?.kind,
      },
      { labelKey: "approvalHistory.fields.reason", value: t(REASON_LABELS[reason]) },
    ];
    return details.filter((detail): detail is Detail => Boolean(detail.value));
  });

  protected toggle({ currentTarget }: MouseEvent): void {
    // The click that ends a selection of the command must not close the row.
    const selection = getSelection();
    if (
      selection?.isCollapsed === false &&
      currentTarget instanceof Node &&
      currentTarget.contains(selection.anchorNode)
    ) {
      return;
    }
    this.open.update((open) => !open);
  }
}
