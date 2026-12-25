import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { descendantCards } from "@ui/pages/chat/components/chat-activity-operations.ts";
import type {
  ActivityOperationContext,
  ActivityOperationGroup,
  ActivityOperationProps,
} from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { ChatToolCard } from "./tool-card";
import type { ToolCardOptions } from "./tool-card-types";

registerEnglishCatalog(registerChatToolLabelsEnglish);

export function operationContext({
  contexts,
  group,
}: Pick<ActivityOperationProps, "contexts" | "group">): ActivityOperationContext {
  const context = contexts.get(group.card);
  if (!context) {
    throw new Error("The activity has no context for one of its tool calls.");
  }
  return context;
}

export function operationRunInterrupted(operation: ActivityOperationProps): boolean {
  const runId = operation.contexts.get(operation.group.card)?.runId;
  return Boolean(runId && operation.options.interruptedRunIds?.has(runId));
}

/** A tool call of an activity group, with the calls that it made inside it. */
@Component({
  selector: "app-activity-operation",
  imports: [ChatToolCard],
  template: `
    <openclaw-chat-tool-card
      [card]="operation().group.card"
      [options]="cardOptions()"
      [hasChildren]="operation().group.children.length > 0"
      [children]="nested"
    />
    <ng-template #nested>
      @for (child of operation().group.children; track identity(child)) {
        <app-activity-operation [operation]="childOperation(child)" />
      }
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityOperation {
  readonly operation = input.required<ActivityOperationProps>();
  /** Shows the open card without its row, below a row that stands for several calls. */
  readonly hideSummary = input(false);

  private readonly context = computed(() => operationContext(this.operation()));
  private readonly expanded = computed(() => {
    const { options, group } = this.operation();
    return (
      this.hideSummary() ||
      (options.isToolExpanded?.(this.context().disclosureId, group.card) ?? false)
    );
  });
  protected readonly cardOptions = computed((): ToolCardOptions => {
    const operation = this.operation();
    const { options, group } = operation;
    const { messageKey, disclosureId, onOpenWorkspaceFile } = this.context();
    const expanded = this.expanded();
    return {
      ...options,
      messageKey,
      onOpenWorkspaceFile,
      interrupted: operationRunInterrupted(operation),
      expanded,
      hideSummary: this.hideSummary(),
      onToggleExpanded: () => options.onToggleToolExpanded?.(disclosureId, expanded),
      activityCards: [group.card, ...descendantCards(group)],
      executionCards: group.executionCards,
    };
  });

  protected identity(group: ActivityOperationGroup): string {
    return group.card.callId ?? operationContext({ ...this.operation(), group }).disclosureId;
  }

  protected childOperation(group: ActivityOperationGroup): ActivityOperationProps {
    return { ...this.operation(), group };
  }
}
