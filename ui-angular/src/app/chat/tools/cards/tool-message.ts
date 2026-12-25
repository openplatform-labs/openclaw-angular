import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type TemplateRef,
} from "@angular/core";
import { readNodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { unwrapToolCallForDisplay } from "@openclaw-src/agents/tool-display-call.js";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { isRoutineWidgetReceipt } from "@ui/lib/chat/tool-cards.ts";
import { resolveToolDisplayIdentity } from "@ui/lib/chat/tool-display-identity.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { GroupedMessagePresentation } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { toolResultSurfaceProps } from "@ui/pages/chat/components/chat-tool-render-model.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { PluginSurface } from "../../../shared/plugin-host/view/plugin-surface";
import { OmittedMedia } from "../../media/attachments/attachment-status-card";
import { ChatImportBoundary } from "./chat-import-boundary";
import { LoadingToolRow } from "./loading-tool-row";
import { TOOL_CARD_NEIGHBOURS, ToolCardNeighbour } from "./neighbour-views";
import { ToolApprovalReviews } from "./tool-approval-reviews";
import { useToolCardStyles } from "./tool-card-styles";
import { ChatToolIcon } from "./tool-icon";

registerEnglishCatalog(registerChatToolLabelsEnglish);

const standaloneToolRow = lazyComponent(() =>
  import("./standalone-tool-row").then((module) => module.StandaloneToolRow),
);

/**
 * A message that only carries the result of tools: a row that opens to show the content of the
 * message, which the bubble passes as a template.
 */
@Component({
  selector: "app-tool-message",
  imports: [
    ChatImportBoundary,
    ChatToolIcon,
    LoadingToolRow,
    NgTemplateOutlet,
    OmittedMedia,
    PluginSurface,
    ToolApprovalReviews,
    ToolCardNeighbour,
  ],
  template: `
    @let message = state();
    @if (permission(); as permission) {
      <app-tool-card-neighbour
        [view]="permission.view"
        [inputs]="{ request: permission.request, onRetry: options().onPermissionRetry }"
      />
    } @else if (surfaceProps(); as result) {
      <ng-template
        [appPluginSurface]="'tool-result'"
        [surfaceProps]="result"
        [presented]="options().presented ?? true"
        [enabled]="options().mediaReadAllowed !== false"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </ng-template>
    } @else {
      <ng-container [ngTemplateOutlet]="content" />
    }
    <ng-template #content>
      <div
        class="chat-tool-msg-collapse chat-tool-msg-collapse--manual"
        [class.is-open]="message.toolMessageExpanded"
        [style.display]="routineReceipt() ? 'none' : null"
      >
        <app-chat-import-boundary
          [source]="row"
          [inputs]="{ state: message, options: options() }"
          [fallback]="placeholder"
        />
        <ng-template #placeholder>
          <app-loading-tool-row>
            <openclaw-chat-tool-icon
              toolRowIcon
              [name]="display()?.icon ?? 'zap'"
              [tool]="tool()"
            />
            <span class="chat-tool-msg-summary__label">{{ label() }}</span>
          </app-loading-tool-row>
        </ng-template>
        @if (!message.toolMessageExpanded) {
          <app-omitted-media [items]="message.omittedMedia" />
        } @else if (!message.inspectedImage) {
          <div class="chat-tool-msg-body">
            <ng-container [ngTemplateOutlet]="renderContents()" />
          </div>
        }
        @for (card of message.toolCards; track card.callId ?? card) {
          <openclaw-chat-tool-reviews [card]="card" />
        }
      </div>
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolMessage {
  readonly state = input.required<GroupedMessagePresentation>();
  readonly options = input.required<GroupedMessageOptions>();
  readonly renderContents = input.required<TemplateRef<unknown>>();

  private readonly neighbours = inject(TOOL_CARD_NEIGHBOURS);
  protected readonly row = standaloneToolRow;
  protected readonly permission = computed(() => {
    const view = this.neighbours.permissionCard;
    const request = readNodePermissionRequest(
      asNullableRecord(this.state().singleToolCard?.details)?.permissionMissing,
    );
    return view && request ? { view, request } : undefined;
  });
  protected readonly routineReceipt = computed(() => {
    const card = this.state().singleToolCard;
    return Boolean(card && isRoutineWidgetReceipt(card));
  });
  protected readonly display = computed(() => {
    const card = this.state().singleToolCard;
    return card ? resolveToolDisplayIdentity(unwrapToolCallForDisplay(card).name) : undefined;
  });
  protected readonly tool = computed(() => {
    const display = this.display();
    return display && { toolName: display.name, pluginToolIcons: this.options().pluginToolIcons };
  });
  protected readonly label = computed(() => {
    const { markdown, images } = this.state();
    const display = this.display();
    return display && !markdown && images.length === 0
      ? display.label
      : t("chat.toolCards.toolOutput");
  });
  /** For a plugin that draws the results of its tools itself: the `tool-result` surface. */
  readonly surfaceProps = computed(() => {
    const { singleToolCard, toolRenderOptions, toolMessageExpanded } = this.state();
    return singleToolCard
      ? toolResultSurfaceProps(singleToolCard, {
          ...toolRenderOptions,
          expanded: toolMessageExpanded,
        })
      : undefined;
  });

  constructor() {
    useToolCardStyles();
  }
}
