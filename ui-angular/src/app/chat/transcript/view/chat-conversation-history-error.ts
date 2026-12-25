import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * In place of the transcript when its history could not be read. Put it into the alert that the
 * view around it owns:
 *
 *     <div class="chat-history-error" role="alert">
 *       <app-chat-conversation-history-error [message]="notice.message" (retry)="retry($event)" />
 *     </div>
 *
 * `retry` gives the button, which knows whether it had the focus.
 *
 * Port of ui/src/pages/chat/components/chat-conversation-history-error.tsx.
 */
@Component({
  selector: "app-chat-conversation-history-error",
  imports: [Button, TranslatePipe],
  template: `
    <div
      class="chat-history-error__stage"
      [attr.title]="message() || null"
      [attr.aria-description]="message() || null"
    >
      <svg class="chat-history-error__art" viewBox="0 0 112 88" fill="none" aria-hidden="true">
        <path
          d="M37 13h52a9 9 0 0 1 9 9v29a9 9 0 0 1-9 9h-5l-9 8v-8H37a9 9 0 0 1-9-9V22a9 9 0 0 1 9-9Z"
          fill="var(--bg-elevated)"
          stroke="var(--border)"
        />
        <path
          d="M22 29h47a9 9 0 0 1 9 9v25a9 9 0 0 1-9 9H34l-11 8v-8h-1a9 9 0 0 1-9-9V38a9 9 0 0 1 9-9Z"
          fill="var(--bg)"
          stroke="var(--muted)"
          stroke-opacity=".6"
        />
        <path
          d="M27 45h33M27 55h23"
          stroke="var(--muted)"
          stroke-opacity=".55"
          stroke-width="2"
          stroke-linecap="round"
        />
        <circle
          cx="82"
          cy="61"
          r="13"
          fill="var(--bg-elevated)"
          stroke="var(--bg)"
          stroke-width="4"
        />
        <path d="M82 55v6M82 66v.1" stroke="var(--muted)" stroke-width="2" stroke-linecap="round" />
      </svg>
      <h2>{{ "chat.historyUnavailableTitle" | t }}</h2>
      <p>{{ message() || ("chat.historyUnavailableBody" | t) }}</p>
      <button
        #action
        appButton
        type="button"
        kind="secondary"
        size="md"
        class="chat-history-error__retry"
        [icon]="refresh"
        (click)="retry.emit(button().nativeElement)"
      >
        {{ "common.retry" | t }}
      </button>
    </div>
  `,
  styleUrl: "./styles/history-error.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatConversationHistoryError implements AfterViewInit {
  /** The reason that the gateway gave. */
  readonly message = input("");
  /** Gets the button while it is on the page. The result releases it. */
  readonly bindRetry = input<(button: HTMLButtonElement) => void | (() => void)>();
  readonly retry = output<HTMLButtonElement>();

  protected readonly refresh = iconFor("refresh");
  private readonly destroyRef = inject(DestroyRef);
  protected readonly button = viewChild.required<unknown, ElementRef<HTMLButtonElement>>("action", {
    read: ElementRef,
  });

  ngAfterViewInit(): void {
    const release = this.bindRetry()?.(this.button().nativeElement);
    if (release) {
      this.destroyRef.onDestroy(release);
    }
  }
}
