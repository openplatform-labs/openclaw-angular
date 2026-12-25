import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../../shared/carbon/icon.directive";
import { IconButton } from "../../../../../shared/ui/icon-button";
import { ComposerContextStripStyles } from "../../views/composer-context-strip";
import type { GoalCard } from "../goal-card";
import type { GoalModeView } from "../goal-mode";
import { ChatGoal } from "./goal-card-view";

/** The goal above the composer. */
@Component({
  selector: "app-composer-goal",
  imports: [ChatGoal],
  template: `
    @if (card().view()) {
      <div class="agent-chat__goal-float"><app-chat-goal [card]="card()" /></div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerGoal {
  readonly card = input.required<GoalCard>();
}

/** Says that the composer writes a goal: `createGoalMode`. */
@Component({
  selector: "app-goal-composer-mode",
  imports: [ComposerContextStripStyles, IconButton, IconDirective],
  template: `
    @if (mode(); as view) {
      <app-composer-context-strip-styles />
      <div
        class="agent-chat__goal-mode composer-context-strip"
        role="group"
        [attr.aria-label]="view.label"
      >
        <span class="agent-chat__goal-mode-label composer-context-strip__label">
          <span class="composer-context-strip__icon"><svg [appIcon]="icons.flag"></svg></span>
          <span class="composer-context-strip__label-text">{{ view.text }}</span>
        </span>
        <button
          appIconButton
          class="composer-context-strip__dismiss"
          [size]="28"
          [icon]="icons.x"
          [label]="view.cancelLabel"
          [tooltip]="false"
          [disabled]="view.pending"
          (click)="cancelMode.emit()"
        ></button>
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalComposerMode {
  readonly mode = input.required<GoalModeView | null>();
  /** `ChatGoalState.cancel`. */
  readonly cancelMode = output();
  protected readonly icons = iconData;
}
