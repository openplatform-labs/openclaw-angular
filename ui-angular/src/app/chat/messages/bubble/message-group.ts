import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MessageGroup as MessageGroupData } from "@ui/lib/chat/chat-types.ts";
import { normalizeRoleForGrouping } from "@ui/lib/chat/message-normalizer.ts";
import {
  isInterSessionMessage,
  isSessionActivityGroup,
  readInterSessionSummary,
} from "@ui/pages/chat/chat-turn-boundary.ts";
import { isActivityMessageGroup } from "@ui/pages/chat/chat-turn-presentation.ts";
import type { GroupMessage } from "@ui/pages/chat/components/chat-message-group-frame.ts";
import { resolveGroupReplyLine } from "@ui/pages/chat/components/chat-reply-attribution.ts";
import type { ChatMessageGroupOptions } from "../../tools/rich-cards/message-views";
import { ChatSessionActivity } from "../../tools/rich-cards/sessions/session-activity";
import { ActivityGroup } from "./activity-group";
import { FramedMessageGroup } from "./framed-message-group";
import { neutralGroupOptions, ownedGroupOptions, prepareGroupMessage } from "./group-options";
import { MessageActions } from "./message-actions";
import { PreparedMessage, type PreparedMessageOptions } from "./prepared-message";
import { useMessageStyles } from "./message-styles";

/** Messages that another session or an automation wrote into this one. */
@Component({
  selector: "app-session-activity-group",
  imports: [ChatSessionActivity, MessageActions, PreparedMessage],
  template: `
    <app-chat-session-activity
      [group]="group()"
      [options]="options()"
      [content]="content"
      [actions]="actions"
    />
    <ng-template #content let-item let-index="index">
      <app-prepared-message
        [group]="group()"
        [item]="item"
        [index]="index"
        [prepared]="entries().get(item.key)?.prepared"
        [options]="entries().get(item.key)?.options ?? owned()"
      />
    </ng-template>
    <ng-template #actions let-item let-owner="owner">
      <app-message-actions
        [details]="entries().get(item.key)?.prepared?.actions"
        [options]="owned()"
        [actionOwner]="owner"
        [messageKey]="item.key"
      />
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionActivityGroup {
  readonly group = input.required<MessageGroupData>();
  readonly options = input.required<ChatMessageGroupOptions>();

  protected readonly owned = computed(() =>
    ownedGroupOptions(this.group(), neutralGroupOptions(this.options())),
  );
  protected readonly entries = computed(
    () =>
      new Map(
        this.group().messages.map((item) => [
          item.key,
          {
            prepared: prepareGroupMessage(this.group(), item, this.owned()),
            options: this.optionsOf(item),
          },
        ]),
      ),
  );

  constructor() {
    useMessageStyles();
  }

  private optionsOf(item: GroupMessage): PreparedMessageOptions {
    const options = this.owned();
    const summary = readInterSessionSummary(item.message);
    return {
      ...options,
      isForwarded: true,
      onToggleUserMessageExpanded:
        isInterSessionMessage(item.message) && !summary && !options.searchResult
          ? options.onToggleUserMessageExpanded
          : undefined,
      forwardedDescription: summary
        ? { text: summary, disclosureId: "session-activity:" + item.key }
        : undefined,
      replyLine: resolveGroupReplyLine(
        { ...this.group(), messages: [item] },
        options.resolveReplyPreview,
      ),
    };
  }
}

/**
 * A group of messages: of a person, of an agent, tool calls, or messages of another session.
 *
 * Port of MessageGroup in ui/src/pages/chat/components/chat-message-group-view.tsx.
 */
@Component({
  selector: "app-message-group",
  imports: [ActivityGroup, FramedMessageGroup, SessionActivityGroup],
  template: `
    @switch (kind()) {
      @case ("session-activity") {
        <app-session-activity-group [group]="group()" [options]="options()" />
      }
      @case ("activity") {
        <app-activity-group [groups]="[group()]" [options]="owned()" presentation="standalone" />
      }
      @case ("frame") {
        <app-framed-message-group [group]="group()" [options]="options()" />
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageGroup {
  readonly group = input.required<MessageGroupData>();
  readonly options = input.required<ChatMessageGroupOptions>();

  protected readonly owned = computed(() => ownedGroupOptions(this.group(), this.options()));
  protected readonly kind = computed(() => {
    const group = this.group();
    const { bubbleMode, showToolCalls } = this.options();
    if (isSessionActivityGroup(group)) {
      return "session-activity";
    }
    if (
      !group.compaction &&
      normalizeRoleForGrouping(group.role) === "tool" &&
      showToolCalls === false
    ) {
      return "hidden";
    }
    return isActivityMessageGroup(group, bubbleMode) ? "activity" : "frame";
  });
}
