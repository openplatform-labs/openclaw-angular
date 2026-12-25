import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { useToolCardStyles } from "../../tools/cards/tool-card-styles";
import { ChatRetryStatus } from "./chat-retry-status";
import {
  type ChatWorkingIndicatorOptions,
  type ReadingIndicatorItem,
  WorkingStatus,
} from "./working-status";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * The agent works on an answer. In the bubble view it is a bubble with dots that opens, and nothing
 * while `bubbleActivityActive` says that such a bubble is already there.
 */
@Component({
  selector: "app-chat-working-indicator",
  imports: [ChatRetryStatus, TranslatePipe, WorkingStatus],
  template: `
    @let state = options();
    @if (!inBubble()) {
      <app-working-status [part]="part()" [options]="state" />
    } @else if (!state.bubbleActivityActive) {
      <details class="chat-bubble-activity chat-bubble-activity--working">
        <summary
          class="chat-bubble-activity__summary"
          [attr.aria-label]="
            (state.waitingApproval ? 'chat.waitingForApproval' : 'chat.view.workingDetails') | t
          "
        >
          @if (state.waitingApproval || state.retryAt !== undefined) {
            <span class="chat-activity-group__label chat-activity-group__label--live">
              @if (state.waitingApproval) {
                {{ "chat.waitingForApproval" | t }}
              } @else {
                <openclaw-chat-retry-status [retryAt]="state.retryAt" />
              }
            </span>
          } @else {
            <span class="chat-bubble-dots chat-bubble-dots--working" aria-hidden="true"
              ><span></span><span></span><span></span
            ></span>
          }
        </summary>
        <div class="chat-bubble-activity__details">
          <app-working-status [part]="part()" [options]="state" />
        </div>
      </details>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatWorkingIndicator {
  readonly part = input.required<ReadingIndicatorItem>();
  readonly options = input.required<ChatWorkingIndicatorOptions>();

  protected readonly inBubble = computed(() => {
    const { bubbleMode, waitingSubagents } = this.options();
    return Boolean(bubbleMode && !waitingSubagents?.sessions.length);
  });

  constructor() {
    useToolCardStyles();
  }
}
