import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import type { ProgressCard, SessionRunStatus } from "@openclaw/gateway-protocol";
import {
  progressCardPresentation,
  REFRESH_STATUS_LABEL_KEYS,
  type SessionProgressCardRefreshAction,
} from "@ui/components/session-progress-card.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionProgressCardRuntime } from "@ui/lib/session-progress-runtime.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { MarkdownStyles } from "../../content-views/markdown-styles";
import { Tooltip } from "../../floating/tooltip.directive";
import { iconFor } from "../../ui/icons";
import {
  CardActivity,
  presentProgressCard,
  ProgressRuntime,
  Steps,
} from "./progress-card-content";
import { ProgressCardMarkdown } from "./progress-card-markdown";
import { SessionProgressStyles } from "./progress-styles";

/** The note and the steps of a progress card, without a frame. */
@Component({
  selector: "app-progress-details-content",
  imports: [MarkdownStyles, ProgressCardMarkdown, ProgressRuntime, SessionProgressStyles, Steps],
  template: `
    @let state = view();
    <app-markdown-styles />
    <app-session-progress-styles />
    <div class="task-progress-details__plan" [attr.data-has-steps]="hasSteps()">
      @if (!hideRuntime() && runtime(); as runtime) {
        <span
          [appProgressRuntime]="runtime"
          [hasActiveRun]="hasActiveRun()"
          [sessionStatus]="sessionStatus()"
          [terminalOutcome]="state.runOutcome"
        ></span>
      }
      @if (card().markdown; as markdown) {
        <app-progress-card-markdown [markdown]="markdown" />
      }
      @if (hasSteps()) {
        <ol
          appProgressSteps
          [steps]="card().steps ?? []"
          [hasActiveRun]="state.hasCurrentRunActivity"
          [sessionStatus]="state.effectiveSessionStatus"
        ></ol>
      }
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressDetailsContent {
  readonly card = input.required<ProgressCard>();
  readonly sessionStatus = input<SessionRunStatus>();
  readonly startedAt = input<number>();
  readonly endedAt = input<number>();
  readonly hasActiveRun = input<boolean>();
  readonly runtime = input<SessionProgressCardRuntime>();
  readonly hideRuntime = input(false, { transform: booleanAttribute });

  protected readonly hasSteps = computed(() => Boolean(this.card().steps?.length));
  protected readonly view = computed(() =>
    presentProgressCard({
      card: this.card(),
      sessionStatus: this.sessionStatus(),
      startedAt: this.startedAt(),
      endedAt: this.endedAt(),
      hasActiveRun: this.hasActiveRun(),
      runtime: this.runtime(),
    }),
  );
}

/** Asks the agent for a new progress card. `reserved` keeps the place while it cannot be asked. */
@Component({
  selector: "app-progress-details-refresh",
  imports: [CardActivity, IconDirective, Tooltip, TranslatePipe],
  template: `
    @if (action() || reserved()) {
      <button
        type="button"
        class="task-progress-details__refresh"
        [attr.aria-label]="
          (pending()
            ? 'sessionProgressCard.refresh.pending'
            : 'sessionProgressCard.refresh.label'
          ) | t
        "
        [attr.aria-busy]="pending()"
        [attr.aria-disabled]="action() ? null : 'true'"
        [attr.aria-description]="action() ? null : ('sessionProgressCard.widgetLoading' | t)"
        [attr.data-pending]="pending()"
        [disabled]="disabled() || pending()"
        [appTooltip]="details"
        [appTooltipOptions]="{ placement: 'top', disabled: disabled() || hideTooltip() }"
        (click)="refresh($event)"
      >
        <svg [appIcon]="iconFor(pending() ? 'loader' : 'refresh')"></svg>
      </button>
    }
    <ng-template #details>
      <span class="task-progress-details__refresh-tooltip">
        <span>{{ "sessionProgressCard.refresh.label" | t }}</span>
        <span [appCardActivity]="view()" hideCount [hideTooltip]="desktopDetails()"></span>
      </span>
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressDetailsRefresh {
  readonly card = input.required<ProgressCard>();
  readonly action = input<SessionProgressCardRefreshAction>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly desktopDetails = input(false, { transform: booleanAttribute });
  readonly hideTooltip = input(false, { transform: booleanAttribute });
  readonly reserved = input(false, { transform: booleanAttribute });

  protected readonly iconFor = iconFor;
  protected readonly pending = computed(() => this.action()?.state === "pending");
  protected readonly view = computed(() => {
    i18nRevision();
    return progressCardPresentation(this.card());
  });

  protected refresh(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.disabled() && !this.pending()) {
      this.action()?.onRefresh(this.card());
    }
  }
}

/** Says how the refresh went, with a button to try again. */
@Component({
  selector: "app-progress-details-refresh-status",
  imports: [TranslatePipe],
  template: `
    @if (action()?.state; as state) {
      <div class="task-progress-details__refresh-status" role="status" [attr.data-state]="state">
        <span>{{ text() }}</span>
        @if (state === "failed" || state === "timeout") {
          <button
            type="button"
            class="task-progress-details__retry"
            [disabled]="disabled()"
            (click)="retry($event)"
          >
            {{ "common.retry" | t }}
          </button>
        }
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressDetailsRefreshStatus {
  readonly card = input.required<ProgressCard>();
  readonly action = input<SessionProgressCardRefreshAction>();
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly text = computed(() => {
    const state = this.action()?.state;
    return state ? t(REFRESH_STATUS_LABEL_KEYS[state]) : "";
  });

  protected retry(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.disabled()) {
      this.action()?.onRefresh(this.card());
    }
  }
}
