import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  ViewEncapsulation,
} from "@angular/core";
import {
  approvalReviewPath,
  compactApprovalCommand,
  summarizeApprovalScopeLabel,
} from "@ui/app/approval-presentation.ts";
import {
  canDecideApproval,
  type ExecApprovalDecision,
  type ExecApprovalRequest,
} from "@ui/app/exec-approval.ts";
import {
  inboxDecisionLabel,
  inboxDecisionOrder,
} from "@ui/components/sidebar-approval-decisions.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import { ApprovalCountdown, createApprovalTime } from "./approval-countdown";
import {
  approvalDecisionLabel,
  approvalTitle,
  needsReviewPage,
  resolveApprovalDecisions,
} from "./approval-decisions";
import { ApprovalTurnLabel } from "./exec-approval-content";
import { PluginApprovalArguments } from "./plugin-approval-arguments";
import { SidebarAttentionFocusTarget } from "./sidebar-attention-focus";

registerEnglishCatalog(registerApprovalsEnglish);

export type SidebarApprovalDecision = {
  readonly event: Event;
  readonly approvalId: string;
  readonly decision: ExecApprovalDecision;
};

/** Longer commands do not fit on the line of a phone. */
const FITS = 32;

/**
 * A request in the inbox: one line of the command, which opens, and the decisions. Not only the
 * tooltip has the whole command, because a finger or a keyboard cannot open that.
 */
@Component({
  selector: "openclaw-sidebar-approval-row",
  imports: [
    ApprovalCountdown,
    ApprovalTurnLabel,
    Button,
    IconDirective,
    PluginApprovalArguments,
    SidebarAttentionFocusTarget,
    TranslatePipe,
  ],
  template: `
    <article
      class="sidebar-approval-row sidebar-issues-panel__details--warning"
      data-attention-kind="pendingApproval"
      [attr.data-approval-id]="approval().id"
    >
      <span class="sidebar-issues-panel__icon sidebar-approval-row__icon" aria-hidden="true">
        <svg [appIcon]="icon"></svg>
      </span>
      <div class="sidebar-approval-row__content">
        <div
          appSidebarAttentionFocus="row-only"
          class="sidebar-approval-row__header"
          data-issue-row-focus
          tabindex="-1"
        >
          @if (openSessionHref(); as href) {
            <a
              appSidebarAttentionFocus
              class="sidebar-issues-panel__entity sidebar-approval-row__open-session"
              [attr.href]="href"
              [attr.title]="title()"
              (click)="openSession.emit($event)"
              >{{ title() }}</a
            >
          } @else {
            <span class="sidebar-issues-panel__entity" [attr.title]="title()">{{ title() }}</span>
          }
          <openclaw-approval-countdown
            class="sidebar-approval-row__timer"
            role="timer"
            compact
            titled
            [expiresAtMs]="approval().expiresAtMs"
          />
        </div>
        @let request = approval().request;
        @if (cut()) {
          <button
            appSidebarAttentionFocus
            type="button"
            class="sidebar-approval-row__command mono"
            [attr.aria-expanded]="whole()"
            [attr.title]="request.command"
            (click)="whole.set(!whole())"
          >
            <span class="sidebar-approval-row__command-text"
              ><span aria-hidden="true">$ </span>{{ whole() ? request.command : command() }}</span
            >
            <svg class="sidebar-approval-row__chevron" [appIcon]="chevronIcon"></svg>
          </button>
        } @else {
          <div class="sidebar-approval-row__command mono" [attr.title]="request.command">
            <span class="sidebar-approval-row__command-text"
              ><span aria-hidden="true">$ </span>{{ command() }}</span
            >
          </div>
        }
        @if (scope(); as scope) {
          <div class="exec-approval-scope">{{ scope }}</div>
        }
        @if (approval().request.warningText; as warning) {
          <div class="sidebar-approval-row__message" role="note">{{ warning }}</div>
        }
        <app-approval-turn-label sidebar [actor]="approval().request.turnActor" />
        @if (approval().kind === "plugin") {
          <app-plugin-approval-arguments [approval]="approval()" />
          <a appSidebarAttentionFocus class="exec-approval-review" [attr.href]="reviewPath()">{{
            "execApproval.details" | t
          }}</a>
        }
        <div
          class="sidebar-approval-row__actions"
          role="group"
          [attr.aria-label]="'approvalPage.actionsLabel' | t"
        >
          @for (action of decisions(); track action.decision) {
            @if (action.review) {
              <a
                appButton
                appSidebarAttentionFocus
                class="sidebar-approval-row__action"
                kind="primary"
                [attr.href]="reviewPath()"
                [attr.aria-disabled]="blocked() ? 'true' : null"
                (click)="review($event)"
                >{{ action.label }}</a
              >
            } @else {
              <button
                appButton
                appSidebarAttentionFocus
                type="button"
                [class]="
                  'sidebar-approval-row__action sidebar-approval-row__action--' + action.decision
                "
                [kind]="action.kind"
                [disabled]="blocked() || !allowed()"
                [attr.aria-label]="
                  'execApproval.decisionRequest' | t: { decision: action.label, command: command() }
                "
                (click)="
                  decision.emit({
                    event: $event,
                    approvalId: approval().id,
                    decision: action.decision,
                  })
                "
              >
                {{ action.label }}
              </button>
            }
          }
        </div>
        @if (connected() && !allowed()) {
          <div class="sidebar-approval-row__message" [attr.role]="grantError() ? 'alert' : 'note'">
            {{ "execApproval.reviewOnly" | t }}
          </div>
        }
        @if (error() && !grantError()) {
          <div
            class="sidebar-approval-row__message sidebar-approval-row__message--error"
            role="alert"
          >
            {{ error() }}
          </div>
        }
      </div>
    </article>
  `,
  styleUrls: ["./styles/exec-approval-text.css", "./styles/sidebar-approval-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarApprovalRow {
  readonly approval = input.required<ExecApprovalRequest>();
  readonly busy = input.required<boolean>();
  readonly connected = input.required<boolean>();
  readonly canGrant = input.required<boolean>();
  readonly error = input<string | null>(null);
  /** With it the title is a link to the session that asks. */
  readonly openSessionHref = input<string>();
  readonly sessionTitle = input<string | null>();
  readonly decision = output<SidebarApprovalDecision>();
  readonly openSession = output<MouseEvent>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly icon = iconFor("shieldQuestion");
  protected readonly chevronIcon = iconFor("chevronDown");
  protected readonly allowed = computed(() => canDecideApproval(this.approval(), this.canGrant()));
  private readonly now = createApprovalTime(() => this.approval().expiresAtMs);
  private readonly expired = computed(() => this.approval().expiresAtMs <= this.now());
  protected readonly blocked = computed(() => !this.connected() || this.busy() || this.expired());
  protected readonly grantError = computed(
    () => !this.allowed() && this.error() === t("execApproval.reviewOnly"),
  );
  protected readonly command = computed(() =>
    compactApprovalCommand(this.approval().request.command),
  );
  protected readonly cut = computed(
    () => this.command().length > FITS || this.command() !== this.approval().request.command.trim(),
  );
  /** Another request starts with one line again. */
  protected readonly whole = linkedSignal({
    source: () => this.approval().id,
    computation: () => false,
  });
  protected readonly title = computed(() => {
    const approval = this.approval();
    const key = approval.request.sessionKey?.trim();
    return this.sessionTitle() ?? (key ? resolveSessionDisplayName(key) : approvalTitle(approval));
  });
  protected readonly scope = computed(() => {
    const { scope } = this.approval().request;
    return scope ? summarizeApprovalScopeLabel(scope) : null;
  });
  protected readonly reviewPath = computed(() =>
    approvalReviewPath(this.approval(), this.context.basePath),
  );
  protected readonly decisions = computed(() => {
    const approval = this.approval();
    return inboxDecisionOrder(resolveApprovalDecisions(approval)).map((decision) => {
      const review = needsReviewPage(approval, decision);
      const label = approvalDecisionLabel(decision, approval);
      return {
        decision,
        review,
        label: review ? label : inboxDecisionLabel(label),
        kind: ({ "allow-once": "primary", "allow-always": "tertiary", deny: "ghost" } as const)[
          decision
        ],
      };
    });
  });

  protected review(event: Event): void {
    if (this.blocked()) {
      event.preventDefault();
    }
  }
}
