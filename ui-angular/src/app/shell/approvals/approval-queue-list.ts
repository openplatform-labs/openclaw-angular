import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ApprovalAgentAvatar, createApprovalAgentLabel } from "./approval-agent";
import { ApprovalCountdown } from "./approval-countdown";

/** The requests that wait behind the one on screen. */
@Component({
  selector: "app-approval-queue-list",
  imports: [ApprovalAgentAvatar, ApprovalCountdown, TranslatePipe],
  template: `
    @if (others().length > 0) {
      <div
        class="exec-approval-list"
        role="group"
        [attr.aria-label]="'execApproval.morePending' | t: { count: others().length.toString() }"
      >
        <div class="exec-approval-list__heading">
          {{ "execApproval.morePending" | t: { count: others().length.toString() } }}
        </div>
        @for (entry of others(); track entry.approval.id) {
          <button
            type="button"
            class="exec-approval-list__item"
            [attr.aria-label]="
              'execApproval.reviewRequest'
                | t: { agent: entry.agent ?? '—', command: entry.approval.request.command }
            "
            (click)="approvalSelect.emit(entry.approval.id)"
          >
            @if (entry.agentId; as id) {
              <app-approval-agent-avatar class="exec-approval-list__agent" [agentId]="id" />
            } @else {
              <span class="exec-approval-list__agent" aria-hidden="true"></span>
            }
            <span class="exec-approval-list__request">
              @if (entry.agent; as agent) {
                <span class="exec-approval-list__name" [attr.title]="entry.agentId">{{
                  agent
                }}</span>
              }
              <span
                class="exec-approval-list__command mono"
                [attr.title]="entry.approval.request.command"
                [textContent]="entry.approval.request.command"
              ></span>
            </span>
            <span class="exec-approval-list__expiry" aria-hidden="true">
              <openclaw-approval-countdown compact [expiresAtMs]="entry.approval.expiresAtMs" />
            </span>
          </button>
        }
      </div>
    }
  `,
  styleUrl: "./styles/approval-queue-list.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalQueueList {
  readonly queue = input.required<readonly ExecApprovalRequest[]>();
  readonly activeId = input<string>();
  readonly approvalSelect = output<string>();

  private readonly agentLabel = createApprovalAgentLabel();
  protected readonly others = computed(() =>
    this.queue()
      .filter((approval) => approval.id !== this.activeId())
      .map((approval) => {
        const agentId = approval.request.agentId?.trim() || null;
        return { approval, agentId, agent: agentId && this.agentLabel(agentId) };
      }),
  );
}
