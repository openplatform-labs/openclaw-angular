import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import {
  agentRunFrameActiveStatusParts,
  type AgentRunFrameRenderItem,
} from "@ui/pages/chat/chat-agent-run-grouping.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import type { TranscriptFrameOptions } from "../../../transcript/engine/transcript-props";
import { ChatImportBoundary } from "../../cards/chat-import-boundary";
import { WorkGroupSummary } from "../../cards/work-group-summary";
import { McpConnectCards } from "../mcp-connect-card";
import { CHAT_MESSAGE_VIEWS, type ChatMessageGroupOptions } from "../message-views";
import { ChatContinuationActivity } from "../sessions/handoff-sessions";
import { prepareRunFrame, type PreparedRunFrame } from "./prepare-run-frame";
import { type RunFrameContext, type RunFramePartView, updatePartViews } from "./run-frame-parts";

type PartsSource = {
  readonly prepared: PreparedRunFrame;
  readonly options: TranscriptFrameOptions;
  readonly retained: boolean;
};

/**
 * Everything a run did and said, in one group with one header and one footer.
 *
 * Port of ui/src/pages/chat/components/chat-agent-run-frame.tsx. The messages themselves come from
 * CHAT_MESSAGE_VIEWS.
 */
@Component({
  selector: "app-agent-run-frame",
  imports: [
    ChatContinuationActivity,
    ChatImportBoundary,
    McpConnectCards,
    NgComponentOutlet,
    NgTemplateOutlet,
    TranslatePipe,
    WorkGroupSummary,
  ],
  templateUrl: "./agent-run-frame.html",
  // The group around it (`CHAT_MESSAGE_VIEWS`) brings the styles, also those of `chat-turn-recap`.
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentRunFrame {
  readonly frame = input.required<AgentRunFrameRenderItem>();
  readonly options = input.required<TranscriptFrameOptions>();

  protected readonly views = inject(CHAT_MESSAGE_VIEWS);
  protected readonly sourcePreviews = lazyComponent(() =>
    import("../../../media/previews/chat-source-previews").then((m) => m.ChatSourcePreviews),
  );
  private readonly content = viewChild.required<TemplateRef<unknown>>("content");

  /** A run that has not said anything yet shows only its state. */
  protected readonly status = computed(() => {
    const parts = agentRunFrameActiveStatusParts(this.frame());
    return parts && { parts, options: this.options().streamOptions };
  });
  protected readonly prepared = computed(() => prepareRunFrame(this.frame(), this.options()));
  protected readonly completedFragment = computed(() => {
    const { fragment } = this.frame();
    return Boolean(fragment && !fragment.last);
  });
  private readonly shellOptions = computed(() =>
    this.options().renderGroupOptions(this.prepared().shell),
  );
  private readonly context: RunFrameContext = {
    firstBubbleKey: computed(() => this.prepared().firstBubbleKey),
    footerReactionMessageKey: computed(() =>
      this.shellOptions().bubbleMode ? undefined : this.prepared().actionOwner?.key,
    ),
    showToolCalls: computed(() => this.shellOptions().showToolCalls !== false),
  };
  protected readonly parts = linkedSignal<PartsSource, readonly RunFramePartView[]>({
    source: () => ({
      prepared: this.prepared(),
      options: this.options(),
      retained: !this.completedFragment(),
    }),
    computation: ({ prepared, options, retained }, previous) =>
      updatePartViews(prepared, options, this.context, retained ? previous?.value : undefined),
  }).asReadonly();

  protected readonly shellInputs = computed(() => {
    const { shell, replyLine, actionOwner } = this.prepared();
    const { fragment } = this.frame();
    const options: ChatMessageGroupOptions = {
      ...this.shellOptions(),
      frameContent: this.content(),
      frameReplyLine: replyLine,
      frameActionOwner: actionOwner,
      frameHeader: fragment?.first,
      frameFooter: fragment?.last,
    };
    return { group: shell, options };
  });
  protected readonly sourceInputs = computed(() => ({
    sources: this.prepared().sources,
    fetchFavicon: this.options().streamOptions.fetchLinkFavicon,
  }));
}
