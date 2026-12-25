import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import type { ChatSubagentWait } from "@ui/pages/chat/chat-subagent-wait.ts";
import { resolveGroupReplyLine } from "@ui/pages/chat/components/chat-reply-attribution.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type {
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../transcript/engine/transcript-props";
import { ChatAvatar } from "./chat-avatar";
import { ChatTimestamp } from "./chat-timestamp";
import { useMessageStyles } from "./message-styles";
import { ReplyConnector, ReplyLineView } from "./reply-line";
import { StreamGroupParts } from "./stream-parts";

/** A reply that an agent writes now, before it is a message of the transcript. */
@Component({
  selector: "app-stream-group",
  imports: [
    ChatAvatar,
    ChatTimestamp,
    ReplyConnector,
    ReplyLineView,
    StreamGroupParts,
    TranslatePipe,
  ],
  template: `
    <div
      #element
      class="chat-group assistant"
      [class.chat-group--reply]="hasReply()"
      [class.chat-group--working]="!source()"
      [class.chat-group--with-footer]="startedAt() !== null"
      [attr.data-chat-row-key]="parts()[0]?.key"
      [attr.data-chat-streaming]="active() ? 'true' : null"
    >
      @if (hasAvatar()) {
        <app-chat-avatar
          role="assistant"
          [assistant]="options().assistant"
          [mediaReadAllowed]="options().mediaReadAllowed"
        />
      }
      <div #messages class="chat-group-messages">
        @if (replyLine().state !== "hidden") {
          <app-reply-line #reply [line]="replyLine()" [actions]="options()" />
        }
        <app-stream-group-parts [parts]="parts()" [options]="options()" presentation="standalone" />
      </div>
      @if (hasReply() && replyLine().state !== "reserved") {
        <app-reply-connector [group]="element" [messages]="messages" [reply]="reply()" />
      }
      @if (startedAt() !== null) {
        <div class="chat-group-footer" [attr.aria-hidden]="active() ? 'true' : null">
          @if (!active()) {
            <div class="chat-group-footer__meta">
              <span class="chat-sender-name">{{
                options().assistant?.name ?? ("sessionsView.assistant" | t)
              }}</span>
              <app-chat-timestamp [timestamp]="startedAt() ?? 0" />
            </div>
          }
        </div>
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreamGroup {
  readonly parts = input.required<readonly TranscriptStreamPart[]>();
  readonly options = input.required<TranscriptStreamOptions>();

  protected readonly startedAt = computed(() => {
    const starts = this.parts().flatMap((part) => (part.kind === "stream" ? [part.startedAt] : []));
    return starts.length > 0 ? Math.min(...starts) : null;
  });
  protected readonly active = computed(() =>
    this.parts().some(
      (part) => part.kind === "reading-indicator" || (part.kind === "stream" && part.isStreaming),
    ),
  );
  protected readonly source = computed(() => this.parts().find((part) => part.kind === "stream"));
  protected readonly hasAvatar = computed(
    () => Boolean(this.source()) && this.options().showAssistantAvatar !== false,
  );
  protected readonly replyLine = computed(() => {
    const source = this.source();
    return resolveGroupReplyLine(
      {
        role: "assistant",
        messages: [],
        replyToSender: source?.replyToSender,
        replyToMessage: source?.replyToMessage,
        replyPreviousMessageId: source?.replyPreviousMessageId,
      },
      this.options().resolveReplyPreview,
    );
  });
  protected readonly reply = viewChild("reply", { read: ReplyLineView });
  protected readonly hasReply = computed(
    () => this.replyLine().state !== "hidden" && this.hasAvatar(),
  );

  constructor() {
    useMessageStyles();
  }
}

/** The run waits for subagents, and no message of the transcript says so. */
@Component({
  selector: "app-unplaced-subagent-wait",
  imports: [StreamGroup],
  template: `<app-stream-group [parts]="parts()" [options]="options()" />`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnplacedSubagentWait {
  readonly sessionKey = input.required<string>();
  readonly wait = input.required<ChatSubagentWait>();
  readonly options = input.required<TranscriptStreamOptions>();

  protected readonly parts = computed((): TranscriptStreamPart[] => [
    {
      kind: "reading-indicator",
      key: `waiting-subagents:${this.sessionKey()}`,
      startedAt: this.wait().startedAt,
      waitingOn: "subagents",
    },
  ]);
}
