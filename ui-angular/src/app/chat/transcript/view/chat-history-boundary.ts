import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * "Show earlier messages" between two lines, exactly 44 px high. While it is blocked the button
 * stays, so that the focus does, and does nothing. When it goes away with the last page and had the
 * focus, the conversation gets the focus.
 *
 * Port of ui/src/pages/chat/components/chat-history-boundary.tsx.
 */
@Component({
  selector: "app-chat-history-boundary",
  imports: [TranslatePipe],
  template: `
    <div
      class="chat-history-boundary"
      [class.chat-history-boundary--loading]="loading()"
      [class.chat-history-boundary--error]="failed()"
    >
      <span class="chat-history-boundary__line" aria-hidden="true"></span>
      <button
        #action
        class="chat-history-boundary__action"
        type="button"
        [attr.aria-disabled]="blocked() ? 'true' : null"
        [attr.aria-busy]="loading()"
        [attr.aria-label]="label()"
        (focus)="focused()"
        (blur)="blurred()"
        (click)="blocked() || showEarlier.emit()"
      >
        <span role="status">{{ label() }}</span>
        <span
          class="chat-history-boundary__status"
          [attr.role]="failed() ? 'alert' : null"
          [attr.title]="error() || null"
          >{{ (failed() ? "chat.thread.earlierUnavailable" : "chat.thread.earlierHint") | t }}</span
        >
      </button>
      <span
        class="chat-history-boundary__line chat-history-boundary__line--trailing"
        aria-hidden="true"
      ></span>
    </div>
  `,
  styleUrl: "./styles/history-boundary.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatHistoryBoundary {
  readonly loading = input(false, { transform: flag });
  /** Loading or offline: the button does nothing now. */
  readonly blocked = input(false, { transform: flag });
  readonly error = input<string | null>();
  readonly showEarlier = output();

  protected readonly failed = computed(() => Boolean(this.error()) && !this.blocked());
  protected readonly label = computed(() =>
    t(this.failed() ? "chat.thread.retryEarlier" : "chat.thread.showEarlier"),
  );

  private readonly action = viewChild.required<ElementRef<HTMLButtonElement>>("action");
  /** The transcript around the button, as long as the button has the focus. */
  private conversation: HTMLElement | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.handOff());
  }

  protected focused(): void {
    this.conversation = this.action().nativeElement.closest<HTMLElement>(".chat-thread");
  }

  protected blurred(): void {
    // A browser may report a blur when it removes the element, just before this is destroyed.
    queueMicrotask(() => {
      if (this.action().nativeElement.ownerDocument.activeElement !== this.action().nativeElement) {
        this.conversation = null;
      }
    });
  }

  private handOff(): void {
    const { conversation } = this;
    const document = conversation?.ownerDocument;
    document?.defaultView?.requestAnimationFrame(() => {
      if (conversation?.isConnected && document.activeElement === document.body) {
        conversation.focus({ preventScroll: true });
      }
    });
  }
}

/** Shows or hides the messages that a side chat took over from its parent. 56 px high. */
@Component({
  selector: "app-chat-context-boundary",
  imports: [TranslatePipe],
  template: `
    <div class="chat-history-boundary chat-history-boundary--context">
      <span class="chat-history-boundary__line" aria-hidden="true"></span>
      <button
        type="button"
        class="chat-history-boundary__action"
        [attr.aria-expanded]="expanded()"
        (click)="toggled.emit()"
      >
        {{ (expanded() ? "chat.thread.hideContext" : "chat.thread.showContext") | t }}
      </button>
      <span
        class="chat-history-boundary__line chat-history-boundary__line--trailing"
        aria-hidden="true"
      ></span>
    </div>
  `,
  styleUrl: "./styles/history-boundary.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContextBoundary {
  readonly expanded = input.required<boolean>();
  readonly toggled = output();
}
