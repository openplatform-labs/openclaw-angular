import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { GroupedMessagePresentation } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { MESSAGE_BUBBLE_NEIGHBOURS } from "./neighbours";

/**
 * What a plugin shows at the place of its tool call. Without a plugin host it is the summary that
 * the plugin sent along for this case.
 */
@Component({
  selector: "app-message-inline-views",
  imports: [ChatImportBoundary],
  template: `
    @for (block of blocks(); track block.toolCallId) {
      @if (view) {
        <app-chat-import-boundary [source]="view" [inputs]="inputsOf(block)" />
      } @else {
        <div class="chat-text">{{ block.summary }}</div>
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageInlineViews {
  readonly blocks = input.required<GroupedMessagePresentation["inlineViewBlocks"]>();
  readonly options = input.required<GroupedMessageOptions>();

  protected readonly view = inject(MESSAGE_BUBBLE_NEIGHBOURS).pluginInlineView;

  protected inputsOf(block: GroupedMessagePresentation["inlineViewBlocks"][number]) {
    const { sessionKey, agentId, mediaReadAllowed, presented } = this.options();
    return {
      block,
      sessionKey: sessionKey ?? "",
      agentId,
      presented: mediaReadAllowed !== false && presented,
    };
  }
}
