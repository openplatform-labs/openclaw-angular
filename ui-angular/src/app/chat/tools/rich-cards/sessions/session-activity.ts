import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { resolveIdentityHue } from "@ui/lib/identity-avatar.ts";
import { participantPalette } from "@ui/lib/reactive/participant-palette.ts";
import { rawMessageTimestamp } from "@ui/pages/chat/chat-thread-items.ts";
import { isInterSessionMessage } from "@ui/pages/chat/chat-turn-boundary.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { useToolCardStyles } from "../../cards/tool-card-styles";
import { CHAT_MESSAGE_VIEWS, type ChatMessageGroupOptions } from "../message-views";

type GroupMessage = MessageGroup["messages"][number];

export type SessionActivityEntryContext = {
  readonly $implicit: GroupMessage;
  readonly index: number;
};
export type SessionActivityActionsContext = SessionActivityEntryContext & {
  /** The element around the actions, by which the actions find their place. */
  readonly owner: HTMLElement;
};

/**
 * What another session or an automation wrote into this one: messages of the other session with
 * its avatar, or the updates of an automation behind one line.
 *
 * `content` and `actions` draw one message and its actions (source: `renderEntry`).
 *
 * Port of ui/src/pages/chat/components/chat-session-activity.solid.tsx.
 */
@Component({
  selector: "app-chat-session-activity",
  imports: [IconDirective, NgComponentOutlet, NgTemplateOutlet],
  templateUrl: "./session-activity.html",
  styleUrl: "../styles/session-activity.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionActivity {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<ChatMessageGroupOptions>();
  readonly content = input.required<TemplateRef<SessionActivityEntryContext>>();
  readonly actions = input.required<TemplateRef<SessionActivityActionsContext>>();

  protected readonly views = inject(CHAT_MESSAGE_VIEWS);
  protected readonly chevron = iconFor("chevronRight");
  protected readonly interSession = computed(() =>
    isInterSessionMessage(this.group().messages[0]?.message),
  );
  protected readonly palette = computed(() => {
    const sessionKey = this.group().senderSession?.sessionKey;
    return sessionKey
      ? participantPalette.read()?.style(resolveIdentityHue({ id: sessionKey }))
      : undefined;
  });
  protected readonly avatarInputs = computed(() => ({
    agentId: this.group().senderSession?.agentId ?? this.options().agentId,
    options: this.options(),
  }));
  protected readonly attributionInputs = computed(() => {
    const group = this.group();
    return {
      group,
      options: this.interSession()
        ? { ...this.options(), sourceOnly: true }
        : { ...this.options(), updateCount: group.messages.length },
    };
  });
  private readonly disclosureId = computed(() => "session-activity:" + this.group().key);
  private readonly open = computed(
    () => this.options().isToolMessageExpanded?.(this.disclosureId()) ?? false,
  );
  /** A hit of the search is always open. */
  protected readonly expanded = computed(
    () => Boolean(this.options().searchResult) || this.open(),
  );

  constructor() {
    useToolCardStyles();
  }

  protected timestampOf(item: GroupMessage): number {
    return rawMessageTimestamp(item.message) ?? this.group().timestamp;
  }

  protected toggled(event: Event): void {
    const options = this.options();
    if (options.searchResult || !(event.currentTarget instanceof HTMLDetailsElement)) {
      return;
    }
    const { open } = event.currentTarget;
    if (open !== this.open()) {
      options.onToggleToolMessageExpanded?.(this.disclosureId(), !open);
    }
  }

  protected summaryClick(event: MouseEvent): void {
    const onLink =
      event.target instanceof Element && event.target.closest("a.markdown-session-link");
    if (this.options().searchResult && !onLink) {
      event.preventDefault();
    }
  }
}
