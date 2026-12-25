import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { unwrapToolCallForDisplay } from "@openclaw-src/agents/tool-display-call.js";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import {
  formatCollapsedToolPreviewText,
  formatCollapsedToolSummaryText,
  formatDistinctCollapsedToolSummaryText,
  resolveToolCardOutcome,
} from "@ui/lib/chat/tool-cards.ts";
import { resolveToolDisplay } from "@ui/lib/chat/tool-display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { GroupedMessagePresentation } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { OmittedMedia } from "../../media/attachments/attachment-status-card";
import { MessageImages } from "../../media/attachments/message-images";
import { ExpandedToolCardContent } from "./expanded-tool-card-content";
import { useToolCardStyles } from "./tool-card-styles";
import { ToolDisclosure } from "./tool-disclosure";
import { ChatToolIcon } from "./tool-icon";
import { toolOperationLabel } from "./tool-operation-copy";

registerEnglishCatalog(registerChatToolLabelsEnglish);

const INSPECTION_SIZE = { width: 200, height: 140 };

function collapsedDetail(card: ToolCard, detail: string | undefined): string | undefined {
  if (detail?.trim()) {
    return detail;
  }
  return typeof card.args === "string"
    ? formatCollapsedToolPreviewText(card.inputText?.trim() ? card.inputText : card.args)
    : undefined;
}

type ToolMessageSummary = {
  readonly tool?: { readonly name: string; readonly icon: string };
  readonly label: string;
  /** The tools, or what the only one was asked. */
  readonly names?: string;
  /** The start of the output, when there are no names. */
  readonly preview?: string;
};

function summarize(
  state: GroupedMessagePresentation,
  options: GroupedMessageOptions,
): ToolMessageSummary {
  const { singleToolCard: card, toolCards, markdown, images, isStandaloneToolMessage } = state;
  const tool = card
    ? resolveToolDisplay({ name: card.name, args: card.args, detailMode: "explain" })
    : undefined;
  if (card && unwrapToolCallForDisplay(card).name === "view_image") {
    const outcome = resolveToolCardOutcome(card, options.runActive);
    return {
      tool,
      label:
        outcome === "succeeded" && images.length > 1
          ? t("chat.toolCards.viewedImages", { count: String(images.length) })
          : toolOperationLabel(card, outcome),
    };
  }
  const textOnly = Boolean(markdown) && images.length === 0;
  const rawLabel = tool && !textOnly ? tool.label : t("chat.toolCards.toolOutput");
  const label = formatCollapsedToolSummaryText(rawLabel) ?? rawLabel;
  const detail = card && tool ? collapsedDetail(card, tool.detail) : undefined;
  const toolNames = [...new Set(toolCards.map((toolCard) => toolCard.name))];
  const names = detail
    ? textOnly
      ? card?.outputText?.trim()
        ? "output"
        : undefined
      : detail
    : toolNames.length <= 3
      ? toolNames.join(", ")
      : `${toolNames.slice(0, 2).join(", ")} +${toolNames.length - 2} more`;
  return {
    tool,
    label,
    names: formatDistinctCollapsedToolSummaryText(names, label),
    preview:
      isStandaloneToolMessage && markdown ? formatCollapsedToolPreviewText(markdown) : undefined,
  };
}

/** The row of a message that is nothing but the result of tools, and the picture it looked at. */
@Component({
  selector: "app-standalone-tool-row",
  imports: [
    ChatToolIcon,
    ExpandedToolCardContent,
    IconButton,
    IconDirective,
    MessageImages,
    OmittedMedia,
    ToolDisclosure,
    TranslatePipe,
  ],
  template: `
    @let row = summary();
    <button
      class="chat-inline-disclosure chat-tool-msg-summary"
      type="button"
      appToolDisclosure
      [attr.aria-expanded]="state().toolMessageExpanded"
      (click)="toggle()"
    >
      <span class="chat-tool-msg-summary__icon">
        @if (row.tool; as tool) {
          <openclaw-chat-tool-icon
            [name]="tool.icon"
            [tool]="{ toolName: tool.name, pluginToolIcons: options().pluginToolIcons }"
          />
        } @else {
          <svg [appIcon]="zap"></svg>
        }
      </span>
      <span class="chat-tool-disclosure__content">
        <span class="chat-tool-msg-summary__label">{{ row.label }}</span>
        @if (row.names) {
          <span class="chat-tool-msg-summary__names">{{ row.names }}</span>
        } @else if (row.preview) {
          <span class="chat-tool-msg-summary__preview">{{ row.preview }}</span>
        }
      </span>
      <span class="chat-tool-row__chevron" aria-hidden="true"><svg [appIcon]="chevron"></svg></span>
    </button>
    @if (state().inspectedImage; as card) {
      <div class="row chat-inspection">
        <app-message-images
          [images]="state().images"
          [options]="state().imageRenderOptions"
          [previewBounds]="inspectionSize"
        />
        @if (state().toolRenderOptions.onOpenSidebar) {
          <span class="chat-tool-card__actions">
            <button
              appIconButton
              [icon]="panel"
              [size]="36"
              [label]="'chat.toolCards.openDetails' | t"
              [tooltip]="'chat.toolCards.openDetailsTooltip' | t"
              (click)="openDetails(card)"
            ></button>
          </span>
        }
      </div>
      @if (!state().toolRenderOptions.onOpenSidebar) {
        <details class="chat-tool-wrapper-details">
          <summary>{{ "chat.toolCards.openDetailsTooltip" | t }}</summary>
          <app-expanded-tool-card-content [card]="card" [options]="state().toolRenderOptions" />
        </details>
      }
      <app-omitted-media [items]="state().omittedMedia" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StandaloneToolRow {
  readonly state = input.required<GroupedMessagePresentation>();
  readonly options = input.required<GroupedMessageOptions>();

  protected readonly inspectionSize = INSPECTION_SIZE;
  protected readonly zap = iconFor("zap");
  protected readonly panel = iconFor("panelRightOpen");
  protected readonly chevron = iconFor("chevronRight");
  protected readonly summary = computed(() => summarize(this.state(), this.options()));

  constructor() {
    useToolCardStyles();
  }

  protected toggle(): void {
    const { toolMessageDisclosureId, toolMessageExpanded } = this.state();
    this.options().onToggleToolMessageExpanded?.(toolMessageDisclosureId, toolMessageExpanded);
  }

  protected openDetails(card: ToolCard): void {
    const { sessionKey, agentId } = this.options();
    this.state().toolRenderOptions.onOpenSidebar?.({
      kind: "tool-output",
      card,
      sessionKey,
      agentId,
    });
  }
}
