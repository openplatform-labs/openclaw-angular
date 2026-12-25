import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import type { ActivityOperationProps } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { ActivityOperation } from "./activity-operation";
import { ChatToolCard } from "./tool-card";
import { useToolCardStyles } from "./tool-card-styles";
import type { ToolCardOptions } from "./tool-card-types";

export type InlineToolCardsOptions = Omit<ToolCardOptions, "expanded" | "onToggleExpanded"> & {
  isToolExpanded?: (id: string, card?: ToolCard) => boolean;
  onToggleToolExpanded?: (id: string, expanded?: boolean) => void;
  toolCardOverrides?: ReadonlyMap<ToolCard, ActivityOperationProps | null>;
};

type InlineToolCardItem = {
  readonly key: unknown;
  readonly card: ToolCard;
  readonly options: ToolCardOptions;
  /** Stands for the card. Null: nothing does, the card appears elsewhere. */
  readonly override: ActivityOperationProps | null | undefined;
};

/** The tool calls inside a message, one row each. */
@Component({
  selector: "app-inline-tool-cards",
  imports: [ActivityOperation, ChatToolCard],
  template: `
    <div class="chat-tools-inline">
      @for (item of items(); track item.key) {
        @if (item.override; as operation) {
          <app-activity-operation [operation]="operation" />
        } @else if (item.override === undefined) {
          <openclaw-chat-tool-card [card]="item.card" [options]="item.options" />
        }
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InlineToolCards {
  readonly cards = input.required<readonly ToolCard[]>();
  readonly options = input.required<InlineToolCardsOptions>();

  protected readonly items = computed(() => {
    const options = this.options();
    return this.cards().map((card, index): InlineToolCardItem => {
      const disclosureId = `${options.messageKey}:toolcard:${index}`;
      const expanded = options.isToolExpanded?.(disclosureId, card) ?? false;
      return {
        key: card.callId ?? card,
        card,
        override: options.toolCardOverrides?.get(card),
        options: {
          ...options,
          expanded,
          onToggleExpanded: () => options.onToggleToolExpanded?.(disclosureId, expanded),
        },
      };
    });
  });

  constructor() {
    useToolCardStyles();
  }
}
