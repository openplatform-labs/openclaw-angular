import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PendingSteer } from "@ui/pages/chat/chat-pending-inputs.ts";
import { isChatSendReconnecting } from "@ui/pages/chat/chat-send-presentation.ts";
import type { readPendingSendStatus } from "@ui/pages/chat/chat-thread-items.ts";
import { createTimeout } from "../../../core/adapters/timers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { ChatSendStatusActions } from "./send-status-model";
import { useMessageStyles } from "./message-styles";

export type { ChatSendStatusActions };

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

type SendStatus = ReturnType<typeof readPendingSendStatus>;
const SLOW_AFTER_MS = 350;

/** What happens to a message that the gateway did not confirm yet, with "Retry" and "Discard". */
@Component({
  selector: "app-chat-send-status",
  imports: [TranslatePipe],
  template: `
    @if (shown(); as status) {
      <span
        class="chat-send-status"
        [attr.title]="status.error ?? null"
        [attr.data-send-state]="status.state"
      >
        @if (!steering()) {
          <span class="chat-send-status__part"
            ><span role="status">{{ label() }}</span></span
          >
        }
        @if (retry(); as retry) {
          <span class="chat-send-status__part">
            <span aria-hidden="true">·</span>
            <button
              class="chat-send-status__action chat-send-status__retry"
              type="button"
              [attr.aria-label]="action()?.label ?? ('chat.queue.retryQueuedMessage' | t)"
              (click)="retry(status.id)"
            >
              {{ action()?.label ?? ("chat.queue.retry" | t) }}
            </button>
          </span>
        }
        @if (discard(); as discard) {
          <span class="chat-send-status__part">
            <span aria-hidden="true">·</span>
            <button
              class="chat-send-status__action chat-send-status__discard"
              type="button"
              [attr.title]="'chat.queue.discardPendingMessage' | t"
              (click)="$event.detail <= 1 && discard(status.id)"
            >
              {{ "chat.queue.discard" | t }}
            </button>
          </span>
        }
      </span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSendStatus {
  readonly status = input.required<SendStatus>();
  readonly actions = input.required<ChatSendStatusActions>();
  /** "Steering" stands beside it already. */
  readonly steering = input<boolean>();

  /** A message that is sent quickly shows no status at all. */
  private readonly slow = signal(false);
  private readonly needsReview = computed(() => {
    const state = this.status()?.state;
    return state === "failed" || state === "held";
  });
  private readonly reconnecting = computed(() =>
    isChatSendReconnecting(this.status()?.state, this.actions().connected),
  );
  protected readonly action = computed(() => {
    const action = this.actions().queuedMessageAction;
    return action?.id === this.status()?.id ? action : undefined;
  });
  protected readonly shown = computed(() =>
    this.slow() || this.needsReview() || this.reconnecting() ? this.status() : undefined,
  );
  protected readonly retry = computed((): ((id: string) => void) | undefined =>
    this.needsReview()
      ? (this.action()?.onAction ?? this.actions().onRetryQueuedMessage)
      : undefined,
  );
  protected readonly discard = computed((): ((id: string) => void) | undefined => {
    if (!this.needsReview() && !this.reconnecting() && this.status()?.state !== "submitting") {
      return undefined;
    }
    const action = this.action();
    return action ? action.onDiscard : this.actions().onDiscardQueuedMessage;
  });
  protected readonly label = computed(() => {
    const state = this.status()?.state;
    switch (state) {
      case undefined:
        return "";
      case "failed":
        return t("chat.queue.notSent");
      case "held":
        return t("chat.queue.states.needsReview");
      case "waiting-model":
      case "submitting":
      case "waiting-idle":
      case "sending":
        return t("chat.queue.states.waitingToSend");
      case "waiting-reconnect":
        return t(
          this.reconnecting()
            ? "chat.queue.states.waitingForReconnect"
            : "chat.queue.states.waitingToSend",
        );
    }
    return state satisfies never;
  });

  constructor() {
    useMessageStyles();
    createTimeout(
      () => this.slow.set(true),
      () => SLOW_AFTER_MS,
    );
  }
}

/** "Steering" and "Send now" for a message that joins the running reply. */
@Component({
  selector: "app-chat-steer-now",
  imports: [TranslatePipe],
  template: `
    @if (steering() || sendNow()) {
      <div class="chat-steer-now chat-message-source chat-send-status__part">
        @if (steering()) {
          <span class="chat-steer-now__label">{{ "chat.pendingInputs.steering" | t }}</span>
        }
        @if (steering() && sendNow()) {
          <span aria-hidden="true">·</span>
        }
        @if (sendNow(); as send) {
          <button class="chat-send-status__action" type="button" (click)="send()">
            {{ "chat.pendingInputs.sendNow" | t }}
          </button>
        }
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSteerNow {
  readonly steering = input<boolean>();
  readonly input = input<PendingSteer>();
  readonly onSend = input<(runId: string) => void>();

  protected readonly sendNow = computed(() => {
    const steer = this.input();
    const send = this.onSend();
    const runId = steer?.runId;
    return steer?.sendNow && send && runId ? () => send(runId) : undefined;
  });

  constructor() {
    useMessageStyles();
  }
}

/** The same in a row of its own, below a message that is not the last one of its group. */
@Component({
  selector: "app-chat-steer-row",
  imports: [ChatSteerNow],
  template: `
    @if (steering() || (input()?.sendNow && onSend())) {
      <div class="chat-message-actions-row chat-message-actions-row--steer">
        <app-chat-steer-now [steering]="steering()" [input]="input()" [onSend]="onSend()" />
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSteerRow {
  readonly steering = input<boolean>();
  readonly input = input<PendingSteer>();
  readonly onSend = input<(runId: string) => void>();
}
