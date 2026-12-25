import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { readToolApprovalReviews } from "@ui/lib/chat/tool-approval-reviews.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";

registerEnglishCatalog(registerChatToolLabelsEnglish);

const ADVERSE = new Set<string>(["denied", "timed_out", "aborted"]);
const STATUS_KEYS: Readonly<Record<string, string>> = {
  in_progress: "reviewing",
  timed_out: "timedOut",
};

/** What the automatic reviewers of a tool call decided, and why. */
@Component({
  selector: "openclaw-chat-tool-reviews",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (reviews().length > 0) {
      <div class="chat-tool-reviews">
        @for (review of reviews(); track $index) {
          <div class="chat-tool-review" [attr.data-review-status]="review.status">
            <div class="chat-tool-review__header">
              <span class="chat-tool-review__icon"><svg [appIcon]="review.icon"></svg></span>
              <span class="chat-tool-review__label">{{ review.label }}</span>
              @for (chip of review.chips; track $index) {
                <span class="chat-tool-review__chip">{{ chip }}</span>
              }
            </div>
            @if (review.status !== "in_progress") {
              <div class="chat-tool-review__rationale">
                {{ review.rationale ?? ("chat.toolCards.review.noRationale" | t) }}
              </div>
            }
          </div>
        }
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolApprovalReviews {
  readonly card = input.required<ToolCard>();
  protected readonly reviews = computed(() =>
    readToolApprovalReviews(this.card().details).map((review) => ({
      status: review.status,
      rationale: review.rationale,
      icon: iconFor(ADVERSE.has(review.status) ? "shieldX" : "shieldCheck"),
      label: t(`chat.toolCards.review.${STATUS_KEYS[review.status] ?? review.status}`, {
        reviewer: review.label,
      }),
      chips: [
        { kind: "risk", level: review.riskLevel },
        { kind: "authorization", level: review.userAuthorization },
      ].flatMap(({ kind, level }) =>
        level ? [t(`chat.toolCards.review.${kind}`, { level })] : [],
      ),
    })),
  );

  constructor() {
    useToolCardStyles();
  }
}
