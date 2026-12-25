import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerChatToolContentEnglish } from "@ui/i18n/locales/en-chat-tool-content.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { GroupedMessagePresentation } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { ExpandedToolCardContent } from "./expanded-tool-card-content";
import { InlineToolCards, type InlineToolCardsOptions } from "./inline-tool-cards";
import { TOOL_CARD_NEIGHBOURS, ToolCardNeighbour } from "./neighbour-views";
import { useToolCardStyles } from "./tool-card-styles";
import { ToolDataBlock } from "./tool-content";

registerEnglishCatalog(registerChatToolContentEnglish);

/** The tool calls of a message, or for the message of a single tool its open content. */
@Component({
  selector: "app-bubble-tool-cards",
  imports: [ExpandedToolCardContent, InlineToolCards],
  template: `
    @let message = state();
    @if (message.hasToolCards) {
      @if (soleCard(); as card) {
        <app-expanded-tool-card-content [card]="card" [options]="message.toolRenderOptions" />
      } @else {
        <app-inline-tool-cards [cards]="message.toolCards" [options]="options()" />
      }
    }
    @if (failure(); as failure) {
      <div class="chat-tool-card__outcome">{{ failure }}</div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BubbleToolCards {
  readonly state = input.required<GroupedMessagePresentation>();

  protected readonly soleCard = computed(() => {
    const { isStandaloneToolMessage, expandsSingleToolCard, singleToolCard } = this.state();
    return isStandaloneToolMessage && expandsSingleToolCard ? singleToolCard : undefined;
  });
  protected readonly options = computed((): InlineToolCardsOptions => ({
    ...this.state().toolRenderOptions,
    // ToolMessage shows them below the row.
    showApprovalReviews: this.state().isStandaloneToolMessage ? false : undefined,
  }));
  protected readonly failure = computed(() => {
    const { isStandaloneToolMessage, failedToolCard } = this.state();
    if (!isStandaloneToolMessage || !failedToolCard) {
      return undefined;
    }
    const { exitCode } = failedToolCard;
    return exitCode !== undefined && exitCode !== 0
      ? t("chat.toolCards.exitCode", { code: String(exitCode) })
      : t("chat.toolCards.failed");
  });

  constructor() {
    useToolCardStyles();
  }
}

/** The widgets that an assistant placed in its message. */
@Component({
  selector: "app-assistant-views",
  imports: [ToolCardNeighbour, ToolDataBlock],
  template: `
    @for (view of views(); track $index) {
      <div class="chat-tool-card__widget-host">
        @if (previewView; as preview) {
          <app-tool-card-neighbour [view]="preview" [inputs]="view" />
        } @else {
          <app-tool-data-block
            [label]="view.preview.title"
            [text]="view.options.rawText ?? view.preview.url ?? ''"
          />
        }
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantViews {
  readonly state = input.required<GroupedMessagePresentation>();
  readonly options = input.required<GroupedMessageOptions>();

  protected readonly previewView = inject(TOOL_CARD_NEIGHBOURS).toolPreview;
  protected readonly views = computed(() => {
    const { sourceRole, assistantViewBlocks, m: message } = this.state();
    const options = this.options();
    return sourceRole === "assistant"
      ? assistantViewBlocks.map((block) => ({
          preview: block.preview,
          surface: "chat_message" as const,
          options: {
            rawText: block.rawText ?? null,
            canvasPluginSurfaceUrl: options.canvasPluginSurfaceUrl,
            mediaReadAllowed: options.mediaReadAllowed,
            boardProvider: options.boardProvider,
            widgetLayout: options.widgetLayout,
            embedSandboxMode: options.embedSandboxMode ?? ("scripts" as const),
            allowExternalEmbedUrls: options.allowExternalEmbedUrls,
            sessionKey: options.sessionKey,
            messageTimestamp: typeof message.timestamp === "number" ? message.timestamp : undefined,
          },
        }))
      : [];
  });

  constructor() {
    useToolCardStyles();
  }
}
