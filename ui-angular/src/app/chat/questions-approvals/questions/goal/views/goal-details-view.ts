import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { formatGoalUsage } from "@openclaw-src/shared/session-goal-display.js";
import type { SessionGoal } from "@ui/api/types.ts";
import { flag } from "../../../../../shared/carbon/carbon-element";
import { ScrollStateDirective } from "../../../../../shared/ui/scroll-state";
import { createGoalElapsed } from "../goal-card";

/** What a goal is about, and the last note of the agent about it. */
@Component({
  selector: "app-chat-goal-body",
  imports: [ScrollStateDirective],
  template: `
    @if (scrollState()) {
      <div class="agent-chat__goal-detail-objective" appScrollState>{{ goal().objective }}</div>
    } @else {
      <div class="agent-chat__goal-detail-objective">{{ goal().objective }}</div>
    }
    @if (note(); as note) {
      <div class="agent-chat__goal-detail-note">{{ note }}</div>
    }
  `,
  styleUrl: "./styles/goal-detail.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatGoalBody {
  readonly goal = input.required<SessionGoal>();
  readonly resuming = input(false, { transform: flag });
  /** The text scrolls by itself on a phone, so its edges fade. */
  readonly scrollState = input(false, { transform: flag });
  protected readonly note = computed(() =>
    this.resuming() ? undefined : this.goal().lastStatusNote,
  );
}

/** The tokens and the time that a goal took. */
@Component({
  selector: "app-chat-goal-metrics",
  template: `
    <div class="agent-chat__goal-detail-meta">
      @if (usage(); as usage) {
        <span class="agent-chat__goal-detail-usage">{{ usage }}</span>&ngsp;<span
          class="agent-chat__goal-detail-separator"
          aria-hidden="true"
          >·</span
        >&ngsp;
      }
      <span class="agent-chat__goal-detail-duration">{{ elapsed() }}</span>
    </div>
  `,
  styleUrl: "./styles/goal-detail.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatGoalMetrics {
  readonly goal = input.required<SessionGoal>();
  /** The time runs on while the goal is active. */
  readonly live = input(false, { transform: flag });
  protected readonly usage = computed(() => formatGoalUsage(this.goal()));
  protected readonly elapsed = createGoalElapsed(this.goal, this.live);
}
