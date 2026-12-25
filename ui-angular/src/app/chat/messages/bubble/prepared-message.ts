import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import { messageSubagentCompletions } from "@openclaw-src/shared/subagent-completion.js";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { readHandoffDisplay } from "@ui/pages/chat/chat-sessions-yield.ts";
import { listResumedHandoffSessions } from "@ui/pages/chat/chat-subagent-wait.ts";
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { GroupMessage } from "@ui/pages/chat/components/chat-message-group-frame.ts";
import type { AssistantMessageDisclosure } from "@ui/pages/chat/components/chat-message-text-preparation.ts";
import { ChatHandoffResume } from "../../tools/rich-cards/sessions/handoff-sessions";
import { ChatSubagentCompletion } from "../../tools/rich-cards/sessions/subagent-completion";
import { FULL_MESSAGE_RETRY_REVISION_LIMIT } from "../../transcript/engine/message-markdown-model";
import { GroupMessageReactions, messageReactions } from "./group-message-reactions";
import {
  type NeutralGroupOptions,
  ownedGroupOptions,
  prepareGroupMessage,
  type PreparedGroupMessage,
} from "./group-options";
import { GroupedMessage } from "./grouped-message";

/** `options` must come from neutralGroupOptions(). */
export type PreparedMessageOptions = NeutralGroupOptions & Pick<GroupedMessageOptions, "replyLine">;

/** One message of a group: its bubble, or the receipt of a subagent that ended. */
@Component({
  selector: "app-prepared-message",
  imports: [ChatHandoffResume, ChatSubagentCompletion, GroupedMessage, GroupMessageReactions],
  template: `
    @if (completions().length > 0) {
      <app-chat-subagent-completion
        [completions]="completions()"
        [elapsed]="completionDelay()"
        [onOpenSession]="onOpenSession()"
      />
    } @else {
      <app-grouped-message
        [preparation]="current().source"
        [messageKey]="item().key"
        [options]="messageOptions()"
        [onOpenSidebar]="options().onOpenSidebar"
        [reactions]="reactions"
        [avatar]="avatar()"
      />
    }
    @if (resumed(); as handoff) {
      <app-chat-handoff-resume
        [handoff]="handoff"
        [links]="options().handoffSessionLinks"
        [sessions]="resumedSessions()"
      />
    }
    <ng-template #reactions>
      @if (hasReactions()) {
        <app-group-message-reactions
          [group]="group()"
          [messageId]="current().actions?.reactionMessageId"
          [options]="options()"
        />
      }
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreparedMessage {
  readonly group = input.required<MessageGroup>();
  readonly item = input.required<GroupMessage>();
  readonly index = input.required<number>();
  readonly options = input.required<PreparedMessageOptions>();
  /** When the group prepared it already. */
  readonly prepared = input<PreparedGroupMessage>();
  /** How long the run waited for the subagent. */
  readonly completionDelay = input<number>();
  /** Off when the row below the message shows them. */
  readonly bubbleReactions = input(true);
  readonly avatar = input<TemplateRef<unknown>>();

  protected readonly current = computed(
    () => this.prepared() ?? prepareGroupMessage(this.group(), this.item(), this.options()),
  );
  protected readonly completions = computed(() => messageSubagentCompletions(this.item().message));
  protected readonly onOpenSession = computed(() => {
    const subagents = this.options().subagents;
    return subagents?.onOpenSession ?? subagents?.onOpenSubagent;
  });
  private readonly streaming = computed(
    () => Boolean(this.group().isStreaming) && this.index() === this.group().messages.length - 1,
  );
  protected readonly hasReactions = computed(
    () =>
      this.bubbleReactions() &&
      !this.streaming() &&
      messageReactions(this.current().actions?.reactionMessageId, this.options()).length > 0,
  );
  protected readonly messageOptions = computed((): GroupedMessageOptions => {
    const options = this.options();
    const { actions, pendingDelivery } = this.current();
    const entryId = persistedMessageEntryId(this.item().message) ?? undefined;
    return {
      ...ownedGroupOptions(this.group(), options, entryId),
      firstBubbleKey:
        options.firstBubbleKey !== undefined
          ? options.firstBubbleKey
          : (this.group().messages.find((message) => message.hasVisibleContent)?.key ?? null),
      replyLine: options.replyLine,
      isStreaming: this.streaming(),
      pendingDelivery,
      entryId,
      showToolCalls: options.showToolCalls ?? true,
      assistantMessageDisclosure: this.disclosure(),
      messageActions: actions,
    };
  });
  private readonly disclosure = computed((): AssistantMessageDisclosure | undefined => {
    const { actions } = this.current();
    const fullMessage = actions?.fullMessage;
    if (!fullMessage) {
      return undefined;
    }
    const { messageId, state } = fullMessage;
    const retriesExhausted =
      state?.status === "error" && state.revision >= FULL_MESSAGE_RETRY_REVISION_LIMIT;
    return {
      expanded: state?.status === "loaded",
      ...(state?.status === "loaded" ? { markdown: actions.markdown, message: state.message } : {}),
      ...(retriesExhausted
        ? {
            onRetryFullMessage: () => this.options().onToggleAssistantMessageExpanded?.(messageId),
          }
        : {}),
    };
  });

  protected readonly resumed = computed(() => {
    const handoff = readHandoffDisplay(this.item().message);
    const resumedAt = handoff?.resumedAt;
    return handoff && resumedAt !== undefined ? { ...handoff, resumedAt } : undefined;
  });
  protected readonly resumedSessions = computed(() => {
    const { sessionKey, subagents } = this.options();
    const handoff = this.resumed();
    return handoff && sessionKey && subagents
      ? listResumedHandoffSessions(sessionKey, subagents, handoff)
      : [];
  });
}
