import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { TranscriptHeaderView } from "../engine/transcript-props";
import { ChatContextBoundary, ChatHistoryBoundary } from "./chat-history-boundary";

/**
 * What stands above the first message, for `provideTranscriptViews()`: the way to older messages,
 * or to older saved inputs, and to the messages that a side chat took over. The engine reserves
 * `TRANSCRIPT_HISTORY_HEADER_HEIGHT_PX` and `TRANSCRIPT_CONTEXT_HEADER_HEIGHT_PX` for them.
 */
@Component({
  selector: "app-transcript-header",
  imports: [ChatContextBoundary, ChatHistoryBoundary, NgTemplateOutlet],
  template: `
    @let header = view();
    @if (header.history; as history) {
      <app-chat-history-boundary
        [loading]="history.loading"
        [blocked]="history.blocked"
        [error]="history.error"
        (showEarlier)="history.showEarlier()"
      />
    } @else if (header.supplement; as supplement) {
      <ng-container [ngTemplateOutlet]="supplement.content" />
    }
    @if (header.context; as context) {
      <app-chat-context-boundary [expanded]="context.expanded" (toggled)="context.toggle()" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptHeader {
  readonly view = input.required<TranscriptHeaderView>();
}
