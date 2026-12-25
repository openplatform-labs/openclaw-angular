import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import chevron from "@carbon/icons/es/chevron--down/16.js";
import filterIcon from "@carbon/icons/es/filter/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PhoneSheet, PhoneSheetTrigger } from "../../../shared/select/phone-sheet";
import { IconButton } from "../../../shared/ui/icon-button";
import { DateRange } from "./date-range";
import {
  FILTER_KEYS,
  type FilterField,
  FilterFields,
  selectionLabel,
} from "./filter-fields.service";
import { ValuePickerMenu } from "./filter-menu";
import { QueryBar } from "./query-bar";

/** Dates, creator and query on a phone, behind one button. */
@Component({
  selector: "app-usage-filter-sheet",
  imports: [
    DateRange,
    IconButton,
    IconDirective,
    PhoneSheet,
    PhoneSheetTrigger,
    QueryBar,
    TranslatePipe,
    ValuePickerMenu,
  ],
  template: `
    <button
      appIconButton
      class="usage-filter-sheet__trigger"
      [class.active]="active()"
      [size]="36"
      [icon]="filterIcon"
      [label]="'usage.filters.title' | t"
      [appPhoneSheetTrigger]="sheet"
    ></button>
    <app-phone-sheet #sheet [label]="'usage.filters.title' | t">
      <div class="usage-filter-sheet__body">
        <app-usage-date-range labelled />
        <app-usage-query-bar />
        <div class="usage-filter-sheet__facets">
          @for (key of keys; track key) {
            @let field = filters.fields[key];
            <div class="field" [class.usage-creator-filter]="key === 'creator'">
              <span class="name" aria-hidden="true">{{ field.label() }}</span>
              <app-usage-value-picker
                placement="top-start"
                [field]="field"
                [label]="field.label() + ': ' + value(field)"
              >
                <span class="value">{{ value(field) }}</span>
                <svg [appIcon]="chevron"></svg>
              </app-usage-value-picker>
            </div>
          }
        </div>
      </div>
    </app-phone-sheet>
  `,
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      display: inline-flex;
    }

    .usage-filter-sheet__trigger.active {
      background: var(--cds-background-selected);
      color: var(--icon-active);
    }

    .usage-filter-sheet__body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    app-usage-date-range {
      display: flex;
      gap: var(--space-3);
    }

    .usage-filter-sheet__facets {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
    }

    .usage-creator-filter {
      grid-column: 1 / -1;
    }

    .field {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }

    .name {
      color: var(--muted);
      font-size: 13px;
      font-weight: 500;
    }

    app-usage-value-picker {
      --usage-picker-padding: 0 var(--field-padding-inline);

      height: var(--settings-control-height);
      border: 1px solid var(--field-border);
      border-radius: var(--field-radius);
      background: var(--field-bg);
      font-size: var(--field-font-size);
    }

    .value {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
      color: var(--muted);
    }

    @media (forced-colors: active) {
      .usage-filter-sheet__trigger.active {
        outline: 2px solid Highlight;
        outline-offset: -2px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterSheet {
  /** Something is filtered, which the closed sheet does not show. */
  readonly active = input(false);
  protected readonly filters = inject(FilterFields);
  protected readonly keys = FILTER_KEYS;
  protected readonly filterIcon = filterIcon;
  protected readonly chevron = chevron;

  protected value(field: FilterField): string {
    return (
      selectionLabel(field) ??
      t(field.key === "creator" ? "usage.creators.all" : "usage.filters.all")
    );
  }
}
