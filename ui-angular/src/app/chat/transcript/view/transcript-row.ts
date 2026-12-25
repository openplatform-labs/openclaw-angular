import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { ActivityGroup } from "../../messages/bubble/activity-group";
import { MessageGroup } from "../../messages/bubble/message-group";
import { StreamGroup, UnplacedSubagentWait } from "../../messages/bubble/stream-group";
import { ChatDivider } from "../../messages/notices/chat-divider";
import { ChatNotice } from "../../messages/notices/chat-notice";
import { ChatSystemEvents } from "../../messages/notices/chat-system-events";
import { ChatTranscriptStatus } from "../../messages/notices/chat-transcript-status";
import { ChatTypingIndicator } from "../../messages/notices/chat-typing-indicator";
import { WorkGroupSummary } from "../../tools/cards/work-group-summary";
import { AgentRunFrame } from "../../tools/rich-cards/run-frame/agent-run-frame";
import { WIDGET_ROW_REMOVAL } from "../../tools/rich-cards/widgets/canvas/widget-row-removal";
import { RealtimeTalkConversation } from "../../voice/controls/realtime-talk-conversation";
import type { TranscriptRowView } from "../engine/transcript-props";
import { TranscriptRowRemoval } from "../engine/transcript-row-context";

/**
 * The content of one row of the transcript, for `provideTranscriptViews()`.
 *
 * Port of ui/src/pages/chat/components/chat-transcript-rows.ts.
 */
@Component({
  selector: "app-transcript-row",
  imports: [
    ActivityGroup,
    AgentRunFrame,
    ChatDivider,
    ChatNotice,
    ChatSystemEvents,
    ChatTranscriptStatus,
    ChatTypingIndicator,
    MessageGroup,
    RealtimeTalkConversation,
    StreamGroup,
    UnplacedSubagentWait,
    WorkGroupSummary,
  ],
  template: `
    @let row = view();
    @switch (row.kind) {
      @case ("group") {
        <app-message-group [group]="row.group" [options]="row.options" />
      }
      @case ("activity") {
        <app-activity-group
          [groups]="row.groups"
          [options]="row.options"
          [presentation]="row.presentation"
        />
      }
      @case ("stream") {
        <app-stream-group [parts]="row.parts" [options]="row.options" />
      }
      @case ("work") {
        <app-work-group-summary [item]="row.item" [options]="row.options" />
      }
      @case ("frame") {
        <app-agent-run-frame [frame]="row.frame" [options]="row.options" />
      }
      @case ("wait") {
        <app-unplaced-subagent-wait
          [sessionKey]="row.sessionKey"
          [wait]="row.wait"
          [options]="row.options"
        />
      }
      @case ("status") {
        <app-chat-transcript-status [reason]="row.reason" />
      }
      @case ("divider") {
        <app-chat-divider [item]="row.item" />
      }
      @case ("notice") {
        <app-chat-notice
          [item]="row.item"
          [modelCatalog]="row.modelCatalog"
          [presented]="row.presented"
          [recovery]="row.recovery"
          [onOpenHelper]="row.onOpenHelper"
          [onPermissionRetry]="row.onPermissionRetry"
        />
      }
      @case ("system-events") {
        <app-chat-system-events [item]="row.item" />
      }
      @case ("realtime") {
        <app-realtime-talk-conversation
          [entries]="row.entries"
          [assistantName]="row.assistantName"
          [userName]="row.userName"
        />
      }
      @case ("typing") {
        <app-chat-typing-indicator
          [actors]="row.actors"
          [avatarPlacement]="row.avatarPlacement"
          [overflow]="row.overflow"
        />
      }
    }
  `,
  providers: [{ provide: WIDGET_ROW_REMOVAL, useExisting: TranscriptRowRemoval }],
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptRow {
  readonly view = input.required<TranscriptRowView>();
}
