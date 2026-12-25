import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { resolveMessageDisplayMarkdown } from "@ui/lib/chat/message-display.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { GroupedMessagePresentation } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { prepareMarkdownMediaSource } from "@ui/pages/chat/components/chat-message-media-markdown.ts";
import type { MessageTextOptions } from "@ui/pages/chat/components/chat-message-text-preparation.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import type { OpenSidebar } from "../../media/attachments/message-attachment-model";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import type { MarkdownMedia } from "./markdown-text";
import { MessageMarkdown } from "./message-markdown";
import { OrderedMedia, type OrderedMediaContext } from "./ordered-media";

const questionSummary = lazyComponent(() =>
  import("../../questions-approvals/questions/views/async-question-summary").then(
    (module) => module.AsyncQuestionSummary,
  ),
);

/** The words of a message: Markdown with its pictures in order, JSON, or answered questions. */
@Component({
  selector: "app-message-text",
  imports: [ChatImportBoundary, MessageMarkdown],
  template: `
    @if (state().asyncQuestions; as questions) {
      <app-chat-import-boundary
        [source]="questionSummary"
        [inputs]="{ questions, presentation: options().asyncQuestions }"
      />
    } @else if (prepared().json || prepared().text) {
      <app-message-markdown
        [markdown]="prepared().text ?? ''"
        [json]="prepared().json"
        [messageKey]="messageKey()"
        [options]="prepared().options"
        [markdownOptions]="state().markdownRenderOptions"
        [media]="prepared().media"
        [openImageAt]="openImageAt"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageText {
  readonly state = input.required<GroupedMessagePresentation>();
  readonly messageKey = input.required<string>();
  readonly options = input.required<GroupedMessageOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();

  protected readonly questionSummary = questionSummary;
  protected readonly openImageAt = (item: ImageLightboxItem, index: number): void =>
    this.state().imageRenderOptions.openInlineImage(index, item.src);

  protected readonly prepared = computed(() => {
    const state = this.state();
    const options: MessageTextOptions = {
      ...this.options(),
      role: state.isStandaloneToolMessage && !state.renderInOrder ? "tool" : state.normalizedRole,
    };
    let text = state.bodyMarkdown;
    let media: MarkdownMedia | undefined;
    if (!state.asyncQuestions && state.renderInOrder) {
      const { markdown, prefix, items } = prepareMarkdownMediaSource(state.orderedContent);
      text = resolveMessageDisplayMarkdown(state.message, {
        ...state.normalizedMessage,
        content: [{ type: "text", text: markdown }],
      });
      options.assistantMessageDisclosure = state.disclosure
        ? { ...state.disclosure, markdown: text }
        : undefined;
      media = {
        prefix,
        items,
        text: state.bodyMarkdown ?? "",
        view: OrderedMedia,
        context: {
          options: state.imageRenderOptions,
          onOpenSidebar: this.onOpenSidebar(),
          onLoaded: this.options().onAssistantAttachmentLoaded,
          agentId: this.options().agentId,
          sessionKey: this.options().sessionKey,
        } satisfies OrderedMediaContext,
      };
    }
    return { text, options, media, json: state.renderInOrder ? null : state.jsonResult };
  });
}
