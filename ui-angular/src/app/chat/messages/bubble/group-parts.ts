import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import { personActivityLink } from "@ui/components/person-activity-link.ts";
import { messageClientSourcesLabel } from "@ui/lib/chat/message-client-source.ts";
import type { MessageActionDetails } from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import { messageReactionOptions } from "@ui/pages/chat/components/chat-message-reaction-model.ts";
import { PersonName } from "../../../shared/identity/person-link";
import { MessageMeta } from "./chat-timestamp";
import type { GroupFrame, NeutralGroupOptions } from "./group-options";
import { MessageActions, ReplyButton } from "./message-actions";
import { RewindButton } from "./rewind-button";

/** The name and the place that a group of messages came from, for its footer. */
@Component({
  selector: "app-sender-identity",
  imports: [PersonName],
  template: `
    @if (frame().showSenderName) {
      <openclaw-person-name class="chat-sender-name" [label]="frame().who" [link]="link()" />
    }
    @if (frame().suggestedByLabel; as label) {
      <span class="chat-message-source">{{ label }}</span>
    }
    @if (sources(); as label) {
      <span class="chat-message-source">{{ label }}</span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SenderIdentity {
  readonly frame = input.required<GroupFrame>();

  protected readonly link = computed(() => {
    const { group, isPeerGroup, options, who } = this.frame();
    const identity = group.sender?.identity;
    return isPeerGroup && identity?.type === "profile"
      ? personActivityLink(identity.id, options.personActivity, who)
      : null;
  });
  protected readonly sources = computed(() => {
    const { visibleSources } = this.frame();
    return visibleSources?.length ? messageClientSourcesLabel(visibleSources) : undefined;
  });
}

/** The buttons of one message, with its reactions before and its time after them. */
@Component({
  selector: "app-message-actions-row",
  imports: [MessageActions, MessageMeta, NgTemplateOutlet],
  template: `
    <div #owner [class]="rowClass()" [attr.data-message-actions-for]="messageKey()">
      <ng-container [ngTemplateOutlet]="reactions() ?? null" />
      <app-message-actions
        [details]="details()"
        [options]="options()"
        [actionOwner]="owner"
        [messageKey]="messageKey()"
      />
      @if (timestamp() !== undefined) {
        <app-message-meta [timestamp]="timestamp() ?? 0" />
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageActionsRow {
  readonly messageKey = input<string>();
  readonly details = input.required<MessageActionDetails | null | undefined>();
  readonly options = input.required<NeutralGroupOptions>();
  readonly rowClass = input("chat-group-footer-actions");
  readonly timestamp = input<number>();
  readonly reactions = input<TemplateRef<unknown>>();
}

/** Reply, rewind and the other buttons below the last message of a person. */
@Component({
  selector: "app-user-footer-actions",
  imports: [MessageActions, ReplyButton, RewindButton],
  template: `
    @let details = frame().footerActionDetails;
    @if (frame().hasUserFooterActions) {
      <div
        #owner
        class="chat-group-footer-actions"
        [attr.data-message-actions-for]="frame().footerActionMessageKey"
      >
        @if (frame().options.onReply && details?.replyTarget; as target) {
          <app-reply-button [target]="target" (reply)="frame().options.onReply?.($event)" />
        }
        @if (frame().options.onRewind && !frame().options.rewindDisabled) {
          <app-rewind-button (rewind)="frame().options.onRewind?.()" />
        }
        <app-message-actions
          [details]="details"
          [options]="actionOptions()"
          [actionOwner]="owner"
          [messageKey]="frame().footerActionMessageKey"
        />
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserFooterActions {
  readonly frame = input.required<GroupFrame>();

  protected readonly actionOptions = computed(() => {
    const { group, options } = this.frame();
    return {
      ...messageReactionOptions(group, options),
      sessionKey: options.sessionKey,
      agentId: options.agentId,
    };
  });
}
