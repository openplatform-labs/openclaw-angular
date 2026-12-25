import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { UsagePageStore } from "../state/usage-page.store";

/** The first and the last day of the report. A sheet has room for a label above each. */
@Component({
  selector: "app-usage-date-range",
  imports: [TranslatePipe],
  template: `
    @for (field of fields; track field.key) {
      @if (!$first && !labelled()) {
        <span class="usage-separator">{{ "usage.filters.to" | t }}</span>
      }
      <label [class.labelled]="labelled()">
        @if (labelled()) {
          <span>{{ field.labelKey | t }}</span>
        }
        <input
          #date
          type="date"
          class="usage-date-input"
          [attr.aria-label]="labelled() ? null : (field.labelKey | t)"
          [attr.title]="labelled() ? null : (field.labelKey | t)"
          [value]="store.filters()[field.key]"
          (change)="change(field.key, date.value)"
        />
      </label>
    }
  `,
  host: { class: "usage-date-range" },
  // The field tokens of Carbon on the browser's own date field, which opens the calendar of a phone.
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    .usage-separator {
      color: var(--muted);
      font-size: 12px;
    }

    .labelled {
      display: grid;
      flex: 1 1 150px;
      gap: 6px;
      min-width: 0;

      > span {
        color: var(--muted);
        font-size: 13px;
        font-weight: 500;
      }

      > input {
        width: 100%;
      }
    }

    input {
      min-width: 0;
      height: var(--settings-control-height);
      padding: 0 var(--field-padding-inline);
      border: 1px solid var(--field-border);
      border-radius: var(--field-radius);
      background-color: var(--field-bg);
      color: var(--text);
      font-family: inherit;
      font-size: var(--field-font-size);
    }

    /* Keeps the whole toolbar in one row on a tablet. */
    @container (width < 800px) {
      label:not(.labelled) > input {
        width: 148px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DateRange {
  readonly labelled = input(false, { transform: flag });
  protected readonly store = inject(UsagePageStore);
  protected readonly fields = [
    { key: "startDate", labelKey: "usage.filters.startDate" },
    { key: "endDate", labelKey: "usage.filters.endDate" },
  ] as const;

  protected change(key: "startDate" | "endDate", value: string): void {
    this.store.changeDates({ [key]: value });
  }
}
