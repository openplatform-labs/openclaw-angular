import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { ControlUiSurfaceProps } from "@openclaw-src/plugin-sdk/control-ui.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";
import { ErrorDetails } from "../../../shared/ui/error-details";
import { ChatRetryStatus } from "./chat-retry-status";
import { ChatRunFailureHeading } from "./chat-run-failure-heading";
import { CHAT_NOTICE_NEIGHBOURS } from "./notice-neighbours";

const RECOVERY_LABELS = {
  retry: "chat.recovery.tryAgain",
  continue: "common.continue",
  choose_model: "chat.recovery.chooseAnotherModel",
  open_models: "chat.recovery.openModels",
  start_new_session: "chat.recovery.startNewSession",
  refresh: "common.refresh",
  check_status: "chat.checkStatus",
  usage_limit_details: "chat.details",
};

export type ChatRunFailureAction = (
  | { id: keyof typeof RECOVERY_LABELS; title?: never }
  | { id: "schedule_retry"; label: string; title: string }
) & {
  run: () => void;
  disabled?: boolean;
};

export type ChatRunFailureWait = {
  resetAt: number;
  time: string;
  /** The time is on another day, so that a countdown makes no sense. */
  dated: boolean;
  title: string;
  cancel: () => void;
};

const COUNTDOWN_MS = 60_000;
const TO_COMPOSER = new Set<ChatRunFailureAction["id"]>(["retry", "continue", "schedule_retry"]);

/**
 * Why a run failed, and what can be done. With a description, usage details or `card` it is a card
 * with buttons, else a line of text. The content of the tag goes beside the technical details.
 */
@Component({
  selector: "openclaw-chat-run-failure-notice",
  imports: [
    Button,
    ChatRetryStatus,
    ChatRunFailureHeading,
    ErrorDetails,
    NgComponentOutlet,
    TranslatePipe,
  ],
  template: `
    <div
      class="chat-run-failure"
      [class.chat-run-failure--card]="isCard()"
      [attr.role]="alert() ? 'alert' : 'status'"
    >
      <div class="chat-run-failure__body">
        <app-chat-run-failure-heading
          [title]="title()"
          [repeatCount]="repeatCount()"
          [waiting]="!!wait()"
        >
          @if (wait(); as wait) {
            @if (countdown()) {
              <openclaw-chat-retry-status [retryAt]="wait.resetAt" />
            } @else {
              {{ "chat.recovery.tryingAt" | t: { time: wait.time } }}
            }
          }
        </app-chat-run-failure-heading>
        @if (description()) {
          <p class="chat-run-failure__description" dir="auto">{{ description() }}</p>
        }
        <app-error-details [error]="files()" [label]="title()">
          <ng-content select="[detailsAction]" ngProjectAs="[detailsAction]" />
        </app-error-details>
        @if (details()) {
          <p class="chat-run-failure__details" dir="auto">{{ details() }}</p>
        }
        @if (isCard() && (wait() || shownActions().length)) {
          <div class="chat-run-failure__actions">
            @for (action of shownActions(); track action.id) {
              <button
                appButton
                type="button"
                class="chat-run-failure__action"
                [class.chat-run-failure__retry]="action.id === 'retry' || action.id === 'continue'"
                [kind]="!wait() && $last ? 'primary' : 'tertiary'"
                [disabled]="action.disabled"
                [attr.title]="action.title"
                (click)="run($event, action)"
              >
                {{ label(action) }}
              </button>
            }
            @if (wait(); as wait) {
              <button
                appButton
                type="button"
                kind="tertiary"
                class="chat-run-failure__action"
                [attr.title]="wait.title"
                (click)="cancel($event, wait)"
              >
                {{ "common.cancel" | t }}
              </button>
            }
          </div>
        }
      </div>
      @if (feedback()) {
        @if (feedbackView(); as view) {
          <ng-container *ngComponentOutlet="view; inputs: { feedback: feedback() }" />
        }
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatRunFailureNotice {
  readonly title = input.required<string>();
  readonly actions = input.required<readonly ChatRunFailureAction[]>();
  readonly description = input<string>();
  readonly card = input(false, { transform: flag });
  readonly alert = input(false, { transform: flag });
  /** Technical text behind "Show details". */
  readonly files = input<string>();
  /** More text that is always visible. */
  readonly details = input<string>();
  readonly repeatCount = input<number>();
  readonly waiting = input<ChatRunFailureWait>();
  /** Functions of the pane. Without `usageDetails` there is no such button. */
  readonly usageDetails = input<() => void>();
  readonly onFocusComposer = input<() => void>();
  readonly feedback = input<ControlUiSurfaceProps["run-failure-feedback"]>();

  protected readonly isCard = computed(() =>
    Boolean(this.card() || this.description() || this.usageDetails()),
  );
  protected readonly wait = computed(() => (this.isCard() ? this.waiting() : undefined));
  protected readonly shownActions = computed((): readonly ChatRunFailureAction[] => {
    const details = this.usageDetails();
    const actions: readonly ChatRunFailureAction[] = details
      ? [...this.actions(), { id: "usage_limit_details", run: details }]
      : this.actions();
    return this.wait() ? actions.filter((action) => action.id === "choose_model") : actions;
  });

  readonly #now = createVisibleTime(1_000, { active: () => this.wait()?.dated === false });
  protected readonly countdown = computed(() => {
    const wait = this.wait();
    return Boolean(wait && !wait.dated && wait.resetAt - this.#now() <= COUNTDOWN_MS);
  });

  readonly #feedback = inject(CHAT_NOTICE_NEIGHBOURS).runFailureFeedback;
  protected readonly feedbackView = computed(() => this.#feedback?.component());

  constructor() {
    effect(() => {
      if (this.feedback()) {
        untracked(() => this.#feedback?.load());
      }
    });
  }

  protected label(action: ChatRunFailureAction): string {
    return action.id === "schedule_retry" ? action.label : t(RECOVERY_LABELS[action.id]);
  }

  protected run(event: Event, action: ChatRunFailureAction): void {
    if (TO_COMPOSER.has(action.id)) {
      this.#leaveButton(event);
    }
    action.run();
  }

  protected cancel(event: Event, wait: ChatRunFailureWait): void {
    this.#leaveButton(event);
    wait.cancel();
  }

  /** The button is about to go away, so the keyboard goes on in the message editor. */
  #leaveButton(event: Event): void {
    const button = event.currentTarget;
    if (button instanceof HTMLElement && button.ownerDocument.activeElement === button) {
      this.onFocusComposer()?.();
    }
  }
}
