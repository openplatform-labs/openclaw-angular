import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { hasForwardedSource } from "@ui/pages/chat/chat-turn-boundary.ts";
import { isActivityMessageGroup } from "@ui/pages/chat/chat-turn-presentation.ts";
import type {
  ChatCompletionDelay,
  ChatMessageGroupOptions,
} from "../../tools/rich-cards/message-views";
import { ActivityGroup } from "./activity-group";
import { neutralGroupOptions, ownedGroupOptions } from "./group-options";
import { PreparedMessage } from "./prepared-message";

/** The messages of a group without its frame, for a run that has the frame around all groups. */
@Component({
  selector: "app-message-group-content",
  imports: [ActivityGroup, PreparedMessage],
  template: `
    @if (activity()) {
      <app-activity-group [groups]="[group()]" [options]="owned()" presentation="continuation" />
    } @else {
      @for (item of group().messages; track item.key; let index = $index) {
        <app-prepared-message
          [group]="group()"
          [item]="item"
          [index]="index"
          [options]="messageOptions()"
          [completionDelay]="
            completionDelay()?.key === item.key ? completionDelay()?.elapsed : undefined
          "
          [bubbleReactions]="footerReactionMessageKey() !== item.key"
        />
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageGroupContent {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<ChatMessageGroupOptions>();
  /** The footer of the run shows the reactions of this message. */
  readonly footerReactionMessageKey = input<string>();
  readonly completionDelay = input<ChatCompletionDelay>();

  protected readonly activity = computed(() =>
    isActivityMessageGroup(this.group(), this.options().bubbleMode),
  );
  protected readonly owned = computed(() => ownedGroupOptions(this.group(), this.options()));
  protected readonly messageOptions = computed(() => ({
    ...neutralGroupOptions(this.owned()),
    isForwarded: hasForwardedSource(this.group()),
  }));
}
