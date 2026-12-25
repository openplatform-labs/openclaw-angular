import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { UsagePageStore } from "../state/usage-page.store";
import { FilterChip } from "./chip";
import { FilterFields, selectionLabel, selectionNames } from "./filter-fields.service";
import { ValuePickerMenu } from "./filter-menu";
import { matchedSessions, totalSessions } from "./session-counts";

/** The filters in use. The chip of a field opens its list. */
@Component({
  selector: "app-usage-applied-filters",
  imports: [CdsButton, FilterChip, TranslatePipe, ValuePickerMenu],
  template: `
    @if (filters.any()) {
      <div class="usage-applied-row">
        @for (chip of chips(); track chip.field.key) {
          <app-usage-chip
            class="usage-filter-chip--field"
            [removeLabel]="removeLabel(chip.name)"
            [attr.title]="chip.names"
            (remove)="chip.field.clear()"
          >
            <app-usage-value-picker [field]="chip.field" [label]="chip.name + ': ' + chip.names">
              <span class="strong">{{ chip.name }}</span>
              <span class="quiet">{{
                (chip.several ? "usage.filters.isAnyOf" : "usage.filters.is") | t
              }}</span>
              <span class="strong value">{{ chip.value }}</span>
            </app-usage-value-picker>
          </app-usage-chip>
        }
        @if (filters.hasErrors()) {
          <app-usage-chip
            [removeLabel]="removeLabel('usage.filters.hasErrors' | t)"
            (remove)="filters.toggleErrors()"
          >
            <span class="strong value">{{ "usage.filters.hasErrors" | t }}</span>
          </app-usage-chip>
        }
        @for (term of filters.otherTerms(); track $index) {
          <app-usage-chip
            [removeLabel]="removeLabel(term.raw)"
            (remove)="filters.removeTerm(term.raw)"
          >
            <span class="value code" [attr.title]="term.raw">{{ term.raw }}</span>
          </app-usage-chip>
        }
        <cds-button
          class="usage-applied-row__clear"
          kind="ghost"
          size="sm"
          (click)="filters.clearAll()"
          >{{ "usage.filters.clearAll" | t }}</cds-button
        >
        <span class="usage-applied-row__count">{{ matching() }}</span>
      </div>
    }
  `,
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      display: contents;
    }

    .usage-applied-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    app-usage-value-picker {
      --usage-picker-padding: 0 4px 0 10px;

      height: 100%;
      border-radius: var(--radius-md) 0 0 var(--radius-md);
    }

    .strong {
      color: var(--text-strong);
      font-weight: 500;
    }

    .quiet {
      color: var(--muted);
    }

    .value {
      overflow: hidden;
      color: var(--text-strong);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .code {
      font-family: var(--mono);
    }

    .usage-applied-row__count {
      margin-inline-start: auto;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppliedFilters {
  private readonly store = inject(UsagePageStore);
  protected readonly filters = inject(FilterFields);

  protected readonly chips = computed(() =>
    this.filters.applied().map((key) => {
      const field = this.filters.fields[key];
      return {
        field,
        name: field.label(),
        names: selectionNames(field).join(", "),
        value: selectionLabel(field) ?? "",
        several: field.selected().length > 1,
      };
    }),
  );
  /** Only for a query that the gateway has answered. */
  protected readonly matching = computed(() =>
    this.store.report.hasData() && this.store.filters().query.trim()
      ? t("usage.query.ofTotal", {
          shown: formatNumber(matchedSessions(this.store)),
          total: formatNumber(totalSessions(this.store)),
        })
      : "",
  );

  protected removeLabel(name: string): string {
    return `${t("usage.filters.remove")}: ${name}`;
  }
}
