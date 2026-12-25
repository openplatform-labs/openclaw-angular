import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MessageActionDetails } from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import { createMediaQuery } from "../../../shared/content/platform";
import { MessageMeta } from "./chat-timestamp";
import { GroupMessageReactions } from "./group-message-reactions";
import type { GroupFrame } from "./group-options";
import { MessageActionsRow, SenderIdentity } from "./group-parts";

/** The buttons of a message that is not the last of its group: a row, on a phone a whole footer. */
@Component({
  selector: "app-earlier-message-actions",
  imports: [GroupMessageReactions, MessageActionsRow, MessageMeta, SenderIdentity],
  template: `
    <ng-template #rowReactions>
      @if (reactionsId(); as id) {
        <app-group-message-reactions
          [group]="frame().group"
          [messageId]="id"
          [options]="frame().options"
        />
      }
    </ng-template>
    @if (phone()) {
      <div class="chat-group-footer chat-message-footer">
        @if (reactionsId(); as id) {
          <app-group-message-reactions
            [group]="frame().group"
            [messageId]="id"
            [options]="frame().options"
          />
        }
        <div class="chat-group-footer__meta">
          <app-sender-identity [frame]="frame()" />
          <app-message-meta [timestamp]="timestamp()" />
        </div>
        <app-message-actions-row
          [messageKey]="messageKey()"
          [details]="details()"
          [options]="frame().options"
        />
      </div>
    } @else {
      <app-message-actions-row
        rowClass="chat-message-actions-row"
        [messageKey]="messageKey()"
        [details]="details()"
        [options]="frame().options"
        [reactions]="rowReactions"
        [timestamp]="shownTimestamp()"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EarlierMessageActions {
  readonly frame = input.required<GroupFrame>();
  readonly messageKey = input.required<string>();
  readonly details = input.required<MessageActionDetails | null | undefined>();
  readonly timestamp = input.required<number>();
  /** The message whose reactions stand in the row, while it has some. */
  readonly reactionsId = input<string>();

  protected readonly phone = createMediaQuery(
    "(max-width: 768px), (max-width: 932px) and (max-height: 500px) and (orientation: landscape)",
  );
  protected readonly shownTimestamp = computed(() =>
    this.frame().normalizedRole === "user" ? this.timestamp() : undefined,
  );
}
