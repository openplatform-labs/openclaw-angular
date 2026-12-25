import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  type ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import help from "@carbon/icons/es/help/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { Popover, PopoverBody } from "../floating/popover";

registerEnglishCatalog(registerSettingsEnglish);

/**
 * The question mark after the name of a field: its whole help text and its default value. A form has
 * hundreds of them, so the popover is created on the first click.
 */
@Component({
  selector: "app-config-field-help",
  imports: [IconDirective, Popover, PopoverBody, TranslatePipe],
  template: `
    <button
      #button
      type="button"
      class="settings-section__help-button"
      aria-haspopup="dialog"
      [attr.aria-label]="'configForm.sectionHelp' | t: { section: label() }"
      [attr.aria-controls]="popover()?.panelId"
      [attr.aria-expanded]="popover()?.isOpen() ?? false"
      (click)="toggle()"
    >
      <svg [appIcon]="icon"></svg>
    </button>
    @if (used()) {
      <app-popover
        transient
        placement="top-start"
        panelClass="settings-section__help-popover config-field-help__popover"
        [label]="'configForm.sectionHelp' | t: { section: label() }"
      >
        <ng-template appPopoverBody>
          <div class="settings-section__help-panel">
            @if (help()) {
              <p>{{ help() }}</p>
            }
            @for (text of context(); track $index) {
              <p>{{ text }}</p>
            }
            @if (defaultValue(); as value) {
              <p
                class="settings-section__help-default"
                [textContent]="'configForm.defaultValue' | t: { value }"
              ></p>
            }
          </div>
        </ng-template>
      </app-popover>
    }
  `,
  styleUrls: ["../settings-kit/styles/section-help.css", "./styles/field-help.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "config-field-help", "(click)": "keepFromRow($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigFieldHelp {
  readonly label = input.required<string>();
  readonly help = input<string>();
  /** Help of the groups around the field that have no row of their own. */
  readonly context = input<readonly string[]>();
  readonly defaultValue = input<string>();

  protected readonly icon = help;
  protected readonly used = signal(false);
  protected readonly popover = viewChild(Popover);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("button");
  private readonly changes = inject(ChangeDetectorRef);

  protected toggle(): void {
    if (!this.used()) {
      this.used.set(true);
      this.changes.detectChanges();
    }
    const popover = this.popover();
    if (popover?.isOpen()) popover.close();
    else popover?.openFrom(this.button().nativeElement);
  }

  /** The help sits inside rows, summaries and labels that act on a click themselves. */
  protected keepFromRow(event: Event): void {
    event.stopPropagation();
    if (!(event.target instanceof Node && this.button().nativeElement.contains(event.target))) {
      event.preventDefault();
    }
  }
}
