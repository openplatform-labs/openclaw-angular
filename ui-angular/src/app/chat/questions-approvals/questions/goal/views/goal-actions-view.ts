import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../../../shared/content-views/lazy-component";
import { Tooltip } from "../../../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../../../shared/ui/icons";
import { ChatImportBoundary } from "../../../../tools/cards/chat-import-boundary";
import type { GoalActions } from "../goal-actions";

const resumeDialog = lazyComponent(() =>
  import("./blocked-goal-resume-dialog").then((module) => module.BlockedGoalResumeDialog),
);

/** Edit, pause, go on with and clear a goal: `createGoalActions`. */
@Component({
  selector: "app-chat-goal-actions",
  imports: [ChatImportBoundary, IconDirective, Tooltip],
  template: `
    <span class="agent-chat__goal-command-actions">
      @for (row of actions().rows(); track row.kind) {
        <button
          type="button"
          [class]="'agent-chat__goal-action agent-chat__goal-' + row.kind"
          [attr.aria-label]="row.label"
          [appTooltip]="row.tooltip"
          [appTooltipOptions]="{ describe: row.disabled }"
          [disabled]="row.disabled"
          (click)="actions().run(row.kind)"
        >
          <svg [appIcon]="iconFor(row.icon)"></svg>
          <span class="agent-chat__goal-action-label">{{ row.text }}</span>
        </button>
      }
    </span>
    @if (dialogInputs(); as inputs) {
      <app-chat-import-boundary inline [source]="dialog" [inputs]="inputs" />
    }
  `,
  styleUrls: ["./styles/goal-card.css", "./styles/goal-detail.css", "./styles/goal-phone.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatGoalActions {
  readonly actions = input.required<GoalActions>();

  protected readonly iconFor = iconFor;
  protected readonly dialog = resumeDialog;
  protected readonly dialogInputs = computed(() => {
    const actions = this.actions();
    const dialog = actions.resumeDialog();
    return (
      dialog && {
        dialog,
        keepBlocked: () => actions.keepBlocked(),
        retry: (note: string) => actions.retry(note),
      }
    );
  });
}
