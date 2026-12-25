import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import {
  prepareChatStreamRender,
  resolveMessageActionDetails,
} from "../../transcript/engine/message-markdown-model";
import type {
  TranscriptLiveStream,
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../transcript/engine/transcript-props";
import { ChatWorkingIndicator } from "../notices/chat-working-indicator";
import { GroupedMessage } from "./grouped-message";

registerEnglishCatalog(registerChatSessionEnglish);

const questionSummary = lazyComponent(() =>
  import("../../questions-approvals/questions/views/chat-question-summary").then(
    (module) => module.ChatQuestionSummary,
  ),
);

type Presentation = "standalone" | "continuation";

/** The text that an agent writes now. */
@Component({
  selector: "app-streaming-message",
  imports: [GroupedMessage],
  template: `
    <app-grouped-message
      [preparation]="prepared()"
      [messageKey]="live().key"
      [options]="messageOptions()"
      [onOpenSidebar]="options().onOpenSidebar"
    />
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreamingMessage {
  readonly part = input.required<TranscriptLiveStream>();
  readonly options = input.required<TranscriptStreamOptions>();

  /** New text comes from here, without a new row of the transcript. */
  protected readonly live = computed(
    () => this.options().resolveLiveStream?.(this.part()) ?? this.part(),
  );
  protected readonly prepared = computed(() => prepareChatStreamRender(this.live()));
  protected readonly messageOptions = computed((): GroupedMessageOptions => {
    const options = this.options();
    const part = this.live();
    return {
      ...options,
      isStreaming: part.isStreaming,
      showReasoning: Boolean(part.thinking),
      messageActions: resolveMessageActionDetails(this.prepared(), {
        messageId: part.key,
        onReply: options.onReply,
        senderLabel: options.assistant?.name ?? t("sessionsView.assistant"),
      }),
    };
  });
}

/** One part of a running reply: its text, "working", or a question that was answered. */
@Component({
  selector: "app-stream-part-view",
  imports: [ChatImportBoundary, ChatWorkingIndicator, StreamingMessage],
  template: `
    @let current = part();
    @switch (current.kind) {
      @case ("stream") {
        <app-streaming-message [part]="current" [options]="options()" />
      }
      @case ("reading-indicator") {
        <app-chat-working-indicator [part]="current" [options]="indicatorOptions()" />
      }
      @case ("question") {
        @if (question(); as prompt) {
          <app-chat-import-boundary [source]="questionSummary" [inputs]="{ prompt }" />
        }
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreamPartView {
  readonly part = input.required<TranscriptStreamPart>();
  readonly options = input.required<TranscriptStreamOptions>();
  readonly presentation = input.required<Presentation>();

  protected readonly questionSummary = questionSummary;
  protected readonly question = computed(() => {
    const part = this.part();
    return part.kind === "question"
      ? this.options().questionPrompts?.get(part.questionId)
      : undefined;
  });
  protected readonly indicatorOptions = computed(() => {
    const options = this.options();
    const part = this.part();
    return {
      bubbleMode: options.bubbleMode,
      bubbleActivityActive: options.bubbleActivityActive,
      mascot: options.branding?.mascot,
      workingIndicator: options.branding?.workingIndicator,
      workingPhrases: options.branding?.workingPhrases,
      waitingApproval: options.waitingApproval === true,
      waitingSubagents:
        part.kind === "reading-indicator" && part.waitingOn === "subagents"
          ? options.waitingSubagents
          : undefined,
      sessionLinks: options.handoffSessionLinks,
      runningSubagents: options.runningSubagents,
      onOpenSubagents: options.onOpenSubagents,
      startupLabel: options.startupLabel,
      retryAt: options.retryAt,
      outputTokens: options.runOutputTokens,
      presentation: this.presentation(),
    };
  });
}

/** All parts of a running reply, in order. */
@Component({
  selector: "app-stream-group-parts",
  imports: [StreamPartView],
  template: `
    @for (part of parts(); track part.kind + ":" + part.key) {
      <app-stream-part-view
        [part]="part"
        [options]="partOptions()"
        [presentation]="presentation()"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreamGroupParts {
  readonly parts = input.required<readonly TranscriptStreamPart[]>();
  readonly options = input.required<TranscriptStreamOptions>();
  readonly presentation = input.required<Presentation>();

  protected readonly partOptions = computed(() => ({
    ...this.options(),
    firstBubbleKey: this.firstBubbleKey(),
  }));
  private readonly firstBubbleKey = computed(() => {
    const { firstBubbleKey } = this.options();
    return firstBubbleKey !== undefined
      ? firstBubbleKey
      : (this.parts().find((part) => part.kind === "stream" && part.text.trim())?.key ?? null);
  });
}
