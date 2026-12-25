import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";
import { ToolDisclosure } from "./tool-disclosure";

export type WorkGroupSummaryItem = { readonly key: string; readonly durationMs: number | null };
export type WorkGroupSummaryOptions = {
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly presentation?: "standalone" | "continuation";
  readonly bubbleMode?: boolean;
};

/** "Worked for 2m": stands for everything that a finished run did before its answer. */
@Component({
  selector: "app-work-group-summary",
  imports: [IconDirective, NgTemplateOutlet, ToolDisclosure],
  template: `
    <ng-template #summary>
      <div
        class="chat-activity-group chat-work-group"
        [class.is-open]="options().expanded"
        [class.chat-activity-group--bubble]="options().bubbleMode"
      >
        <button
          class="chat-inline-disclosure chat-activity-group__summary"
          type="button"
          appToolDisclosure
          [attr.aria-expanded]="options().expanded"
          (click)="options().onToggle()"
        >
          <span class="chat-tool-disclosure__content"
            ><span class="chat-activity-group__label">{{ label() }}</span></span
          >
          <span class="chat-inline-disclosure__chevron" aria-hidden="true"
            ><svg [appIcon]="chevron"></svg
          ></span>
        </button>
      </div>
    </ng-template>

    @if (options().presentation === "continuation") {
      <ng-container [ngTemplateOutlet]="summary" />
    } @else {
      <div
        class="chat-group tool chat-group--turn-block chat-group--work"
        [attr.data-chat-row-key]="item().key"
      >
        <div class="chat-group-messages"><ng-container [ngTemplateOutlet]="summary" /></div>
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkGroupSummary {
  readonly item = input.required<WorkGroupSummaryItem>();
  readonly options = input.required<WorkGroupSummaryOptions>();

  protected readonly chevron = iconFor("chevronDown");
  protected readonly label = computed(() => {
    const duration = formatDurationCompact(this.item().durationMs);
    return duration ? t("chat.workRun.workedFor", { duration }) : t("chat.workRun.worked");
  });

  constructor() {
    useToolCardStyles();
  }
}
