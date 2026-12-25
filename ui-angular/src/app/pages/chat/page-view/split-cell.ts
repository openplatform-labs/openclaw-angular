import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { registerUnboundPane } from "@ui/pages/chat/chat-pane-elements.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import type { ChatPagePane } from "../route-page";
import { ChatPageSession } from "./page-session";

/** A pane whose saved session is not known to the Gateway: the next session that opens goes here. */
@Component({
  selector: "div[appUnboundPane]",
  imports: [Button, TranslatePipe],
  template: `
    <strong>{{ "chat.splitView.chooseConversation" | t }}</strong>
    <p>{{ "chat.splitView.missingOwner" | t }}</p>
    @if (onClosePane(); as close) {
      <button appButton type="button" kind="secondary" size="md" (click)="close(paneId())">
        {{ "chat.splitView.closePane" | t }}
      </button>
    }
  `,
  host: {
    class: "chat-split-view__unbound",
    role: "region",
    tabindex: "0",
    "[attr.data-unbound-pane-id]": "paneId()",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnboundPane {
  readonly paneId = input.required<string>();
  readonly onClosePane = input<(paneId: string) => void>();

  protected readonly label = computed(() => t("chat.splitView.chooseConversation"));

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    inject(DestroyRef).onDestroy(registerUnboundPane(element));
  }
}

/** One pane of the split view, with the sessions that it keeps. An element of a column. */
@Component({
  selector: "div[appChatSplitCell]",
  imports: [ChatPageSession, UnboundPane],
  template: `
    @let page = options();
    <div class="chat-pane-cache">
      @if (page.unbound) {
        <div appUnboundPane [paneId]="page.pane.id" [onClosePane]="page.onClosePane"></div>
      } @else {
        @for (sessionKey of sessionKeys(); track sessionKey) {
          <app-chat-page-session [options]="page" [sessionKey]="sessionKey" />
        }
      }
    </div>
  `,
  host: {
    class: "chat-split-view__cell",
    "[class.chat-split-view__cell--active]": "current()",
    "[class.chat-split-view__cell--narrow-hidden]": "options().narrow && !options().active",
    "[attr.aria-current]": "current() ? 'true' : null",
    "[style.flex]": "(options().narrow ? 1 : options().weight) + ' 1 0'",
    "(pointerdown)": "focusPane()",
    "(focusin)": "focusPane()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSplitCell {
  readonly options = input.required<ChatPagePane>();

  protected readonly current = computed(() => this.options().splitMode && this.options().active);
  protected readonly sessionKeys = computed(() =>
    this.options().sessionSlots.filter((sessionKey) => sessionKey !== undefined),
  );

  protected focusPane(): void {
    const { pane, onFocusPane } = this.options();
    onFocusPane(pane.id);
  }
}
