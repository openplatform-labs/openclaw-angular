import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  forwardRef,
  inject,
  output,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { IconDirective } from "../carbon/icon.directive";
import { SettingsRowHost, SettingsRowInputs } from "./row-inputs";
import { SettingsRowText } from "./settings-row-text";

/**
 * A row that leads somewhere:
 *
 *     <a appSettingsNavRow [href]="href()" [label]="…" (navigate)="open()">
 *       <app-settings-value [value]="count()" />
 *     </a>
 *     <button appSettingsNavRow [label]="…" (navigate)="edit()"></button>
 *
 * On a link `navigate` leaves out the clicks that open a new tab or window.
 */
@Component({
  selector: "a[appSettingsNavRow], button[appSettingsNavRow]",
  imports: [IconDirective, SettingsRowText],
  template: `
    <app-settings-row-text>
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
    </app-settings-row-text>
    <span class="settings-row__control"
      ><ng-content /><span class="settings-row__chevron"><svg [appIcon]="chevronRight"></svg></span
    ></span>
  `,
  host: {
    class: "settings-row--nav",
    "[attr.type]": 'link ? null : "button"',
    "(click)": "open($event)",
  },
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsNavRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsNavRow extends SettingsRowHost {
  readonly navigate = output<void>();

  protected readonly chevronRight = chevronRight;
  protected readonly link =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement instanceof HTMLAnchorElement;

  protected open(event: Event): void {
    if (this.link && event instanceof MouseEvent) {
      handleNavigationClick(event, () => this.navigate.emit());
    } else {
      this.navigate.emit();
    }
  }
}
