import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MessageReactionSummary } from "@openclaw/gateway-protocol";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  messageReactionOptions,
  ownReactionEmoji,
  type MessageReactionOptions,
} from "@ui/pages/chat/components/chat-message-reaction-model.ts";
import { MessageReactionPicker, type MessageReactionChoice } from "./message-reaction-picker";

registerEnglishCatalog(registerChatSessionEnglish);

const FACE_LIMIT = 3;
const NAME_LIMIT = 3;
const DETAIL_LIMIT = 8;
const compactCount = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** "You, Ada and 3 others", with yourself first. */
export function reactorNames(
  reaction: MessageReactionSummary,
  userId: string | null | undefined,
): string {
  const you = t("chat.reactions.you");
  const names = reaction.identities
    .map((identity) => (identity.id === userId ? you : (identity.label ?? identity.id)))
    .toSorted((a, b) => Number(b === you) - Number(a === you));
  const shown = names.slice(0, NAME_LIMIT).join(", ");
  const hidden = Math.max(reaction.count, names.length) - Math.min(names.length, NAME_LIMIT);
  if (hidden === 1) {
    return t("chat.reactions.andOneOther", { names: shown });
  }
  return hidden > 1
    ? t("chat.reactions.andOthers", { names: shown, count: String(hidden) })
    : shown;
}

/**
 * The reactions to one message, as a tab on its bubble or in the row below it. Render it only while
 * `messageReactions()` returns some: rows look for the element.
 */
@Component({
  selector: "app-group-message-reactions",
  imports: [MessageReactionPicker],
  template: `
    <openclaw-message-reaction-picker
      [placement]="reactionOptions().reactionPlacement ?? 'bottom-start'"
      [activeEmoji]="own()"
      [disabled]="!reactionOptions().onReact"
      [reactions]="ranked()"
      [summary]="faces"
      [summaryLabel]="label()"
      [summaryDetails]="who"
      (picked)="react($event)"
    />
    <ng-template #faces>
      @for (reaction of ranked().slice(0, faceLimit); track reaction.emoji) {
        <span class="chat-reaction-tab__emoji">{{ reaction.emoji }}</span>
      }
      @if (people() > 1) {
        <span class="chat-reaction-tab__count">{{ compact(people()) }}</span>
      }
    </ng-template>
    <ng-template #who>
      <div class="chat-reaction-who">
        @for (reaction of details(); track reaction.emoji) {
          <span class="chat-reaction-who__emoji">{{ reaction.emoji }}</span>
          <span>{{ reaction.names }}</span>
        }
        @if (ranked().length > detailLimit) {
          <span class="chat-reaction-who__more">+{{ ranked().length - detailLimit }}</span>
        }
      </div>
    </ng-template>
  `,
  host: {
    class: "chat-message-reactions",
    "[class.chat-message-reactions--own]": "own().size > 0",
    "[attr.data-message-id]": "messageId()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupMessageReactions {
  readonly group = input.required<Parameters<typeof messageReactionOptions>[0]>();
  /** Reactions belong to the saved message, so a reply that is being written has none. */
  readonly messageId = input<string>();
  readonly options = input.required<MessageReactionOptions>();

  protected readonly faceLimit = FACE_LIMIT;
  protected readonly detailLimit = DETAIL_LIMIT;
  protected readonly reactionOptions = computed(() =>
    messageReactionOptions(this.group(), this.options()),
  );
  private readonly reactions = computed(() =>
    messageReactions(this.messageId(), this.reactionOptions()),
  );
  protected readonly ranked = computed(() =>
    this.reactions().toSorted((a, b) => b.count - a.count),
  );
  protected readonly own = computed(() =>
    ownReactionEmoji(this.reactions(), this.reactionOptions().userId),
  );
  protected readonly people = computed(
    () =>
      new Set(
        this.ranked().flatMap(({ identities }) =>
          identities.flatMap(({ id }) => (id.startsWith("agent:") ? [] : [id])),
        ),
      ).size,
  );
  protected readonly details = computed(() =>
    this.ranked()
      .slice(0, DETAIL_LIMIT)
      .map((reaction) => ({
        emoji: reaction.emoji,
        names: reactorNames(reaction, this.reactionOptions().userId),
      })),
  );
  protected readonly label = computed(() =>
    this.ranked()
      .map(
        (reaction) => `${reaction.emoji} ${reactorNames(reaction, this.reactionOptions().userId)}`,
      )
      .join("; "),
  );

  protected compact(count: number): string {
    return compactCount.format(count);
  }

  protected react({ emoji, remove }: MessageReactionChoice): void {
    const id = this.messageId();
    if (id) {
      this.reactionOptions().onReact?.(id, emoji, remove);
    }
  }
}

export function messageReactions(
  messageId: string | undefined,
  options: MessageReactionOptions,
): readonly MessageReactionSummary[] {
  return (messageId && options.messageReactions?.get(messageId)) || [];
}
