import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";

/** GitHub was not read, so what stands beside this can be out of date. */
@Component({
  selector: "app-pull-request-status-warning",
  imports: [IconDirective, Tooltip],
  template: `
    @if (warning(); as text) {
      <span
        class="chat-pr__warning"
        role="img"
        [attr.aria-label]="text"
        [appTooltip]="text"
        [appTooltipOptions]="{ describe: false }"
      >
        <svg [appIcon]="icon"></svg>
      </span>
    }
  `,
  styleUrl: "./styles/pull-request-row.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusWarning {
  /** `warning` of the view models. */
  readonly warning = input<string>();

  protected readonly icon = iconData.alertTriangle;
}
