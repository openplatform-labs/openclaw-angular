import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type OnInit,
  untracked,
} from "@angular/core";
import { forwardChatWheelToTranscript } from "@ui/pages/chat/chat-scroll-input.ts";
import { createChatScrollState } from "../../../../pages/chat/thread-model/chat-scroll-state";
import { createTranscript, type Transcript, type TranscriptHost } from "../../engine/transcript";
import type { TranscriptHeaderSupplement, TranscriptProps } from "../../engine/transcript-props";
import { ChatScrollToLatest } from "../chat-scroll-to-latest";
import { ChatThread } from "../chat-thread";
import { TranscriptSearch } from "../chat-transcript-search";
import { provideChatTranscript } from "../provide-chat-transcript";
import { threadProps, withProps } from "./thread-fixtures";

// Test support only, without vitest, so that the gallery can use it too.

/** The scroll state of a pane, without the rest of the pane. */
export const createThreadHost = (sessionKey = "agent:main:main"): TranscriptHost => ({
  sessionKey,
  renderLifecycle: {
    afterCommit(effect) {
      let cancel: ReturnType<typeof effect>;
      const frame = requestAnimationFrame(() => (cancel = effect(() => undefined)));
      return () => {
        cancelAnimationFrame(frame);
        cancel?.();
      };
    },
  },
  chatLastScrollTop: 0,
  chatLastScrollHeight: 0,
  chatHasAutoScrolled: false,
  chatFollowLocked: false,
  chatReadingHistory: false,
  chatNewMessagesBelow: false,
});

let count = 0;

/** A conversation as a pane shows it: its search, its messages and the way to the newest one. */
@Component({
  selector: "app-thread-view-pane",
  imports: [ChatScrollToLatest, ChatThread, TranscriptSearch],
  template: `
    <div class="chat" [class.chat--bubbles]="shown().chatBubbleMode">
      <app-transcript-search [transcript]="transcript" [props]="shown()" />
      <div class="chat-main__conversation">
        <app-chat-thread
          [props]="shown()"
          [transcript]="transcript"
          [mobile]="mobile()"
          [historySupplement]="supplement()"
        >
          <ng-content />
        </app-chat-thread>
      </div>
      <app-chat-scroll-to-latest
        [visible]="below() ?? scroll.newMessagesBelow()"
        (wheel)="wheel($event)"
        (pressed)="scroll.scrollToLatest({ smooth: true })"
      />
    </div>
  `,
  styles: `
    /* From ui/src/styles/chat/startup-layout.css. The pane has them in the app. */
    .chat {
      position: relative;
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
    }

    .chat-main__conversation {
      container: chat-conversation / size;
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }
  `,
  providers: [provideChatTranscript()],
  host: { style: "display: block" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThreadViewPane implements OnInit {
  readonly props = input<Partial<TranscriptProps>>({});
  readonly mobile = input(false);
  readonly supplement = input<TranscriptHeaderSupplement>();
  /** Shows the button of new messages, whatever the reader does. */
  readonly below = input<boolean>();

  readonly paneId = `thread-view-${++count}`;
  readonly host = createThreadHost();
  readonly scroll = createChatScrollState(this.host);
  readonly transcript: Transcript = createTranscript({
    paneId: this.paneId,
    host: this.host,
    scroll: this.scroll,
  });
  readonly shown = computed(() => threadProps(withProps(this.props(), { paneId: this.paneId })));

  ngOnInit(): void {
    this.host.sessionKey = this.shown().sessionKey;
  }

  protected wheel(event: WheelEvent): void {
    forwardChatWheelToTranscript(event, untracked(this.transcript.scrollElement));
  }
}
