import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { QuotaRow } from "./quota";

/**
 * How much of each limit of an account is used, and when it starts again.
 *
 * Port of ui/src/pages/chat/components/chat-composer-quota-metrics.tsx.
 */
@Component({
  selector: "app-quota-metrics",
  imports: [IconDirective],
  template: `
    @for (row of rows(); track $index) {
      <div
        class="context-usage__limit"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        [attr.aria-label]="row.label"
        [attr.aria-valuenow]="row.usedPercent"
        [attr.aria-valuetext]="row.value"
        [style.--quota-strength]="($index < 2 ? $index : 2) * 0.75 + 2"
      >
        <span class="context-usage__limit-fill" [style.width.%]="row.usedPercent"></span>
        <span class="context-usage__limit-tick" aria-hidden="true"></span>
        <div class="context-usage__limit-content">
          <span class="context-usage__limit-label">{{ row.label }}</span>
          @if (row.reset; as reset) {
            <span class="context-usage__limit-reset" [title]="reset.title"
              ><svg [appIcon]="refresh"></svg>{{ reset.text }}</span
            >
          }
          <strong
            class="context-usage__limit-value"
            [class.context-usage__limit-value--warn]="row.level === 'warning'"
            [class.context-usage__limit-value--danger]="row.level === 'danger'"
            >{{ row.value }}</strong
          >
        </div>
      </div>
    }
  `,
  styleUrl: "./styles/context-limits.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "context-usage__limits" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuotaMetrics {
  readonly rows = input.required<readonly QuotaRow[]>();
  protected readonly refresh = iconFor("refresh");
}
