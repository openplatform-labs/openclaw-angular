import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import help from "@carbon/icons/es/help/16.js";
import { IconDirective } from "../carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../floating/popover";

/** The title of a model setting, with a question mark that explains it. */
@Component({
  selector: "app-model-setting-title",
  imports: [IconDirective, Popover, PopoverBody, PopoverTrigger],
  template: `
    {{ heading() }}
    <button
      type="button"
      class="settings-section__help-button"
      [id]="helpId()"
      [attr.aria-label]="helpLabel()"
      [appPopoverTrigger]="popover"
    >
      <svg [appIcon]="help"></svg>
    </button>
    <app-popover #popover panelClass="settings-section__help-popover" [label]="helpLabel()">
      <ng-template appPopoverBody>
        <div class="settings-section__help-panel">
          @for (paragraph of paragraphs(); track $index) {
            <p>{{ paragraph }}</p>
          }
        </div>
      </ng-template>
    </app-popover>
  `,
  styleUrl: "../settings-kit/styles/section-help.css",
  styles: `
    .model-setting-title {
      gap: var(--space-2);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-section__docs model-setting-title" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSettingTitle {
  readonly heading = input.required<string>();
  /** The id of the question mark. */
  readonly helpId = input.required<string>();
  /** The name of the question mark and of what it opens. */
  readonly helpLabel = input.required<string>();
  readonly paragraphs = input.required<readonly string[]>();

  protected readonly help = help;
}
