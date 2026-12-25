import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../../../shared/floating/tooltip.directive";
import { SessionRunSpinner } from "../../../../../shared/session-view/session-run-spinner";
import { iconFor } from "../../../../../shared/ui/icons";
import type { GoalCard } from "../goal-card";
import { ChatGoalActions } from "./goal-actions-view";
import { ChatGoalBody, ChatGoalMetrics } from "./goal-details-view";

/** The goal of a session: `createGoalCard` or `createComposerGoalCard`. */
@Component({
  selector: "app-chat-goal",
  imports: [
    ChatGoalActions,
    ChatGoalBody,
    ChatGoalMetrics,
    IconDirective,
    SessionRunSpinner,
    Tooltip,
  ],
  template: `
    @if (card().view(); as view) {
      <div
        role="group"
        [class]="'agent-chat__goal agent-chat__goal--' + view.tone"
        [attr.data-expanded]="view.expanded"
        [attr.aria-label]="view.label"
        [attr.aria-busy]="view.busy"
      >
        <div class="agent-chat__goal-row">
          <span class="agent-chat__goal-icon" aria-hidden="true">
            @if (view.icon; as icon) {
              <svg [appIcon]="iconFor(icon)"></svg>
            } @else {
              <span class="session-run-spinner"></span>
            }
          </span>
          <span class="agent-chat__goal-copy">
            <span
              class="agent-chat__goal-label"
              role="status"
              [attr.tabindex]="view.pauseReason ? 0 : null"
              [appTooltip]="view.pauseReason"
              >{{ view.status }}</span
            >
            <span class="agent-chat__goal-objective">{{ view.objective }}</span>
          </span>
          <span class="agent-chat__goal-elapsed">{{ card().elapsed() }}</span>
          <span class="agent-chat__goal-actions">
            <app-chat-goal-actions [actions]="card().actions" />
            <button
              type="button"
              class="agent-chat__goal-action agent-chat__goal-expand"
              [attr.aria-expanded]="view.expanded"
              [attr.aria-label]="view.toggleLabel"
              (click)="card().toggle()"
            >
              <svg [appIcon]="view.expanded ? icons.chevronDown : icons.chevronRight"></svg>
            </button>
          </span>
        </div>
        <div
          class="agent-chat__goal-detail"
          [attr.data-expanded]="view.expanded"
          [attr.aria-hidden]="!view.expanded"
          [attr.inert]="view.expanded ? null : ''"
        >
          <div class="agent-chat__goal-detail-content">
            <app-chat-goal-body scrollState [goal]="view.goal" [resuming]="view.busy" />
            <app-chat-goal-metrics [goal]="view.goal" />
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: ["./styles/goal-card.css", "./styles/goal-detail.css", "./styles/goal-phone.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatGoal {
  readonly card = input.required<GoalCard>();
  protected readonly icons = iconData;
  protected readonly iconFor = iconFor;
}
