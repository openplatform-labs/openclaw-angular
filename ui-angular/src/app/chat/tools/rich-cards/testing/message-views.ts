import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type {
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../../transcript/engine/transcript-props";
import {
  type ChatCompletionDelay,
  type ChatMessageGroupOptions,
  provideChatMessageViews,
} from "../message-views";

/** Plain stand-ins for the views of messages, which belong to another unit. */

function textOf(group: MessageGroup): string {
  return group.messages
    .map(({ message }) => {
      const { content } = message as { content?: unknown };
      return typeof content === "string"
        ? content
        : (content as { text?: string }[] | undefined)?.map((part) => part.text ?? "").join(" ");
    })
    .join(" | ");
}

@Component({
  selector: "app-test-message-group",
  imports: [NgTemplateOutlet],
  template: `
    <div
      class="chat-group assistant"
      [attr.data-chat-row-key]="group().key"
      [attr.data-header]="options().frameHeader"
      [attr.data-footer]="options().frameFooter"
      [attr.data-action-owner]="options().frameActionOwner?.key"
      [attr.data-streaming]="group().isStreaming"
    >
      <div class="chat-group-messages">
        <ng-container [ngTemplateOutlet]="options().frameContent ?? null" />
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestMessageGroup {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<ChatMessageGroupOptions>();
}

@Component({
  selector: "app-test-message-group-content",
  template: `<div
    class="chat-bubble"
    [attr.data-group]="group().key"
    [attr.data-first-bubble]="options().firstBubbleKey"
    [attr.data-footer-reactions]="footerReactionMessageKey()"
    [attr.data-delay]="completionDelay()?.elapsed"
  >
    {{ text() }}
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestMessageGroupContent {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<ChatMessageGroupOptions>();
  readonly footerReactionMessageKey = input<string>();
  readonly completionDelay = input<ChatCompletionDelay>();
  protected readonly text = computed(() => textOf(this.group()));
}

@Component({
  selector: "app-test-activity-group",
  template: `<div class="chat-activity-group" [attr.data-presentation]="presentation()">
    {{ groups().length }} steps
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestActivityGroup {
  readonly groups = input.required<readonly MessageGroup[]>();
  readonly options = input.required<ChatMessageGroupOptions>();
  readonly presentation = input<"standalone" | "continuation">("standalone");
}

@Component({
  selector: "app-test-stream-part",
  template: `<div class="chat-stream-part" [attr.data-part]="part().key">{{ text() }}</div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestStreamPart {
  readonly part = input.required<TranscriptStreamPart>();
  readonly options = input.required<TranscriptStreamOptions>();
  readonly presentation = input<"standalone" | "continuation">("standalone");
  protected readonly text = computed(() => {
    const part = this.part();
    return part.kind === "stream" ? part.text : part.kind;
  });
}

@Component({
  selector: "app-test-stream-group",
  template: `<div class="chat-stream-group">{{ parts().length }} parts</div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestStreamGroup {
  readonly parts = input.required<readonly TranscriptStreamPart[]>();
  readonly options = input.required<TranscriptStreamOptions>();
}

@Component({
  selector: "app-test-forwarded-attribution",
  template: `<span class="chat-reply-attribution" [attr.data-source-only]="options().sourceOnly">
    @if (options().updateCount; as count) {
      {{ count }} updates from
    }
    <a class="markdown-session-link" href="#session">{{ group().senderSession?.label }}</a>
  </span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestForwardedAttribution {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<
    ChatMessageGroupOptions & { readonly sourceOnly?: boolean; readonly updateCount?: number }
  >();
}

@Component({
  selector: "app-test-forwarded-avatar",
  template: `<span class="chat-avatar" [attr.data-agent]="agentId()"></span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestForwardedAvatar {
  readonly agentId = input<string>();
  readonly options = input.required<ChatMessageGroupOptions>();
}

@Component({
  selector: "app-test-timestamp",
  template: `<time [attr.datetime]="iso()">{{ iso() }}</time>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestTimestamp {
  readonly timestamp = input.required<number>();
  protected readonly iso = computed(() => new Date(this.timestamp()).toISOString());
}

export const provideTestMessageViews = () =>
  provideChatMessageViews({
    messageGroup: TestMessageGroup,
    messageGroupContent: TestMessageGroupContent,
    activityGroup: TestActivityGroup,
    streamGroup: TestStreamGroup,
    streamPart: TestStreamPart,
    forwardedAttribution: TestForwardedAttribution,
    forwardedAvatar: TestForwardedAvatar,
    timestamp: TestTimestamp,
  });
