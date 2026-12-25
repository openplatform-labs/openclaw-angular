import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  forwardRef,
  input,
  model,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import { IconButton } from "../ui/icon-button";
import { SettingsRowInputs } from "./row-inputs";
import { SettingsRow } from "./settings-row";
import { SettingsRowText } from "./settings-row-text";

/**
 * Settings that are hidden until someone asks for them:
 *
 *     <app-settings-disclosure setting="advanced" [label]="'x.advanced' | t" [(open)]="open">
 *       <app-settings-row … />
 *     </app-settings-disclosure>
 *
 * It is a native `<details>`, because links to a setting inside open it (settings-target-arrival.ts)
 * and so does the browser's own search.
 */
@Component({
  selector: "app-settings-disclosure",
  imports: [IconDirective, SettingsRowText],
  template: `
    <details
      #details
      class="settings-disclosure"
      [class.settings-group]="kind() === 'group'"
      [attr.id]="detailsId()"
      [open]="open()"
      (toggle)="open.set(details.open)"
    >
      <summary
        class="settings-row settings-row--nav settings-disclosure__summary"
        [class.settings-group]="kind() === 'sections'"
        [attr.id]="setting()"
        [attr.data-settings-info]="info() ? '' : null"
      >
        <app-settings-row-text [class.settings-row__text--quiet]="kind() === 'quiet'">
          <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
          <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
        </app-settings-row-text>
        <span class="settings-row__control"
          ><ng-content select="[data-row-control]" /><span
            class="settings-row__chevron settings-disclosure__chevron"
            ><svg [appIcon]="chevronRight"></svg></span
        ></span>
      </summary>
      <div [class]="contentClass()"><ng-content /></div>
    </details>
  `,
  styleUrl: "./styles/disclosure.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsDisclosure) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsDisclosure extends SettingsRowInputs {
  readonly open = model(false);
  /**
   * `group` is a card of its own, `quiet` a small line inside a card, and `sections` opens a column
   * of whole sections below its line.
   */
  readonly kind = input<"group" | "quiet" | "sections">("group");
  readonly detailsId = input<string>();

  protected readonly chevronRight = chevronRight;
  protected readonly contentClass = computed(
    () =>
      ({
        group: "settings-disclosure__rows",
        quiet: "settings-subrows",
        sections: "settings-stack settings-disclosure__sections",
      })[this.kind()],
  );
  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>("details");

  /**
   * For an owner that refuses to close it, in answer to `openChange`. The browser has closed it
   * already, and tells about the opening only later, so the element and `open` change together.
   */
  reopen(): void {
    this.details().nativeElement.open = true;
    this.open.set(true);
  }
}

/**
 * A row with its own control and more rows behind a chevron:
 *
 *     <app-settings-details-row [label]="…" [detailsLabel]="'x.showDetails' | t">
 *       <app-switch data-row-control … />
 *       <app-settings-row … />
 *     </app-settings-details-row>
 */
@Component({
  selector: "app-settings-details-row",
  imports: [IconButton, SettingsRow],
  template: `
    <app-settings-row
      [setting]="setting()"
      [info]="info()"
      [label]="label()"
      [description]="description()"
      [status]="status()"
      [error]="error()"
      [readOnly]="readOnly()"
      [modified]="modified()"
      [usingDefault]="usingDefault()"
    >
      <ng-content select="[data-row-label]" ngProjectAs="[data-row-label]" />
      <ng-content select="[data-row-description]" ngProjectAs="[data-row-description]" />
      <ng-content select="[data-row-control]" />
      @if (hasDetails()) {
        <button
          appIconButton
          class="settings-details-toggle"
          glyph="row"
          [size]="28"
          [icon]="chevronRight"
          [label]="detailsLabel()"
          [tooltip]="false"
          [attr.aria-expanded]="open()"
          (click)="open.set(!open())"
        ></button>
      }
    </app-settings-row>
    @if (hasDetails() && open()) {
      <div class="settings-subrows"><ng-content /></div>
    }
  `,
  styleUrl: "./styles/disclosure.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  providers: [{ provide: SettingsRowInputs, useExisting: forwardRef(() => SettingsDetailsRow) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsDetailsRow extends SettingsRowInputs {
  /** What the chevron opens. */
  readonly detailsLabel = input.required<string>();
  readonly hasDetails = input(true, { transform: flag });

  protected readonly chevronRight = chevronRight;
  protected readonly open = signal(false);
}
