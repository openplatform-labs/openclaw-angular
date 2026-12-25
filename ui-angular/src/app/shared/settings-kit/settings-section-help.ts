import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import help from "@carbon/icons/es/help/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../floating/popover";

/**
 * A question mark that explains a section or a setting:
 *
 *     <app-settings-section-help data-section-action [section]="'x.memory' | t">
 *       <p>…</p> <app-learn-more-link [url]="docs" />
 *     </app-settings-section-help>
 */
@Component({
  selector: "app-settings-section-help",
  imports: [IconDirective, Popover, PopoverBody, PopoverTrigger, TranslatePipe],
  template: `
    <button
      type="button"
      class="settings-section__help-button"
      [attr.aria-label]="'common.helpFor' | t: { section: section() }"
      [appPopoverTrigger]="popover"
    >
      <svg [appIcon]="help"></svg>
    </button>
    <app-popover
      #popover
      placement="bottom-end"
      panelClass="settings-section__help-popover"
      [label]="'common.helpFor' | t: { section: section() }"
    >
      <ng-template appPopoverBody>
        <div class="settings-section__help-panel"><ng-content /></div>
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./styles/section-help.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-section__docs" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSectionHelp {
  /** What the help is about. */
  readonly section = input.required<string>();

  protected readonly help = help;
}
