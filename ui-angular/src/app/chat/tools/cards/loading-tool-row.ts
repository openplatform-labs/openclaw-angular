import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { useToolCardStyles } from "./tool-card-styles";

/**
 * A tool row whose code is on its way. The content is the text; `[toolRowIcon]` and
 * `[toolRowOutcome]` mark the icon and what follows the text.
 */
@Component({
  selector: "app-loading-tool-row",
  imports: [IconDirective],
  template: `
    <button
      class="chat-inline-disclosure chat-tool-msg-summary"
      type="button"
      disabled
      aria-busy="true"
      [class.chat-tool-row]="running() !== undefined"
      [class.chat-tool-row--running]="running()"
    >
      <span
        class="chat-tool-msg-summary__icon"
        [attr.role]="iconLabel() ? 'img' : null"
        [attr.aria-label]="iconLabel()"
        [attr.title]="iconLabel()"
        ><ng-content select="[toolRowIcon]"
      /></span>
      <span class="chat-tool-disclosure__content"><ng-content /></span>
      <ng-content select="[toolRowOutcome]" />
      <span class="chat-tool-row__chevron" aria-hidden="true">
        <svg [appIcon]="chevron"></svg>
      </span>
    </button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingToolRow {
  readonly iconLabel = input<string>();
  readonly running = input<boolean>();
  protected readonly chevron = iconFor("chevronRight");

  constructor() {
    useToolCardStyles();
  }
}
