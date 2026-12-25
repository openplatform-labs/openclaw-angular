import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import type { resolveToolApprovalReviewOutcome } from "@ui/lib/chat/tool-approval-reviews.ts";
import { isToolCardError, isToolCardSkipped } from "@ui/lib/chat/tool-cards.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** "Failed", "Exit code 2" or "Skipped" at the end of a tool row. Nothing after a success. */
@Component({
  selector: "app-tool-outcome-summary",
  template: `
    @if (failure(); as failure) {
      <span class="chat-tool-failure">{{ failure }}</span>
    }
    @if (skipped(); as skipped) {
      <span class="chat-tool-skipped">{{ skipped }}</span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolOutcomeSummary {
  readonly card = input.required<ToolCard>();
  protected readonly failure = computed(() => {
    const card = this.card();
    if (!isToolCardError(card)) {
      return undefined;
    }
    return card.exitCode === undefined || card.exitCode === 0
      ? t("chat.toolCards.failed")
      : t("chat.toolCards.exitCode", { code: String(card.exitCode) });
  });
  protected readonly skipped = computed(() =>
    isToolCardSkipped(this.card()) ? t("chat.toolCards.skipped") : undefined,
  );

  constructor() {
    useToolCardStyles();
  }
}

export type ToolReviewOutcomeValue = ReturnType<typeof resolveToolApprovalReviewOutcome>;

/** The shield of a group of tool calls that a reviewer checked. */
@Component({
  selector: "openclaw-chat-tool-review-outcome",
  imports: [IconDirective],
  template: `
    @if (outcome(); as outcome) {
      <span
        class="chat-activity-group__review-status"
        role="img"
        [attr.data-outcome]="outcome"
        [attr.aria-label]="label()"
      >
        <svg [appIcon]="icon()"></svg>
      </span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolReviewOutcome {
  readonly outcome = input<ToolReviewOutcomeValue>();
  readonly reviewer = input<string>();
  protected readonly label = computed(() =>
    t(`chat.toolCards.review.${this.outcome()}`, { reviewer: this.reviewer() ?? "Review" }),
  );
  protected readonly icon = computed(() => {
    const outcome = this.outcome();
    return iconFor(
      outcome === "denied" ? "shieldX" : outcome === "reviewing" ? "shieldQuestion" : "shieldCheck",
    );
  });

  constructor() {
    useToolCardStyles();
  }
}
