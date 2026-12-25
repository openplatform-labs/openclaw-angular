import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { AppliedFilters } from "../filters/applied-filters";
import { FilterChip } from "../filters/chip";
import { FilterFields } from "../filters/filter-fields.service";
import { QueryText } from "../filters/query-text";
import { SelectionChips } from "../filters/selection-chips";
import { matchedSessions, totalSessions } from "../filters/session-counts";
import { UsagePageStore } from "../state/usage-page.store";
import { SummaryStrip } from "./summary-strip";
import { UsageToolbar } from "./toolbar";

/** Everything above the charts: range and filters, totals, and what is wrong with the report. */
@Component({
  selector: "app-usage-header",
  imports: [
    AppliedFilters,
    FilterChip,
    InlineAlert,
    QueryText,
    SelectionChips,
    SummaryStrip,
    TranslatePipe,
    UsageToolbar,
  ],
  providers: [FilterFields],
  template: `
    <app-usage-toolbar [phone]="phone()" />
    @if (!phone()) {
      <app-usage-applied-filters />
    }
    <app-usage-summary-strip [phone]="phone()" />
    @if (!phone()) {
      <app-usage-selection-chips />
    } @else if (filtered() || phoneCount()) {
      <div class="usage-query-section">
        @if (filtered()) {
          <div class="usage-applied-filters">
            <app-usage-selection-chips />
            @for (term of filters.terms(); track $index) {
              <app-usage-chip
                class="usage-query-chip"
                [removeLabel]="('usage.filters.remove' | t) + ': ' + term.raw"
                (remove)="filters.removeTerm(term.raw)"
              >
                <app-usage-query-text [text]="term.raw" />
              </app-usage-chip>
            }
          </div>
        }
        @if (phoneCount(); as count) {
          <span class="usage-query-count">{{ count }}</span>
        }
      </div>
    }
    @if (warnings(); as warnings) {
      <app-inline-alert class="usage-callout" tone="warning">{{ warnings }}</app-inline-alert>
    }
    @if (store.error(); as error) {
      <app-inline-alert class="usage-callout" tone="danger">{{ error }}</app-inline-alert>
    }
    @if (store.cacheRefresh() === "failed") {
      <app-inline-alert class="usage-callout usage-cache-warning" tone="warning" role="status">{{
        "usage.cacheStatus.paused" | t
      }}</app-inline-alert>
    }
  `,
  host: {
    class: "usage-header",
    "[class.pinned]": "!phone() && store.display().headerPinned",
  },
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      position: relative;
      z-index: 2;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }

    :host(.pinned) {
      position: sticky;
      top: 0;
      z-index: 4;
      padding-block: 12px;
      border-bottom: 1px solid var(--border);
      background: var(--bg);

      /* The page sticks below the padding of the shell. Nothing may scroll through that gap. */
      &::before {
        position: absolute;
        inset-block-end: 100%;
        inset-inline: 0;
        height: var(--space-4);
        background: inherit;
        content: "";
      }
    }

    .usage-query-section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }

    .usage-applied-filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }

    .usage-query-count {
      color: var(--muted);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageHeader {
  readonly phone = input(false);
  protected readonly store = inject(UsagePageStore);
  protected readonly filters = inject(FilterFields, { self: true });

  protected readonly filtered = computed(() => {
    const { selectedDays, selectedSessions } = this.store.filters();
    return this.filters.terms().length + selectedDays.length + selectedSessions.length > 0;
  });
  /** The reason why the report is partial is already in the strip. */
  protected readonly warnings = computed(() =>
    (this.store.result()?.overview?.queryWarnings ?? [])
      .filter((warning) => warning !== this.store.partialNotice())
      .join(" · "),
  );
  /** Only when it says more than the number of sessions in the strip. */
  protected readonly phoneCount = computed(() => {
    const { store } = this;
    const total = totalSessions(store);
    if (!store.report.hasData()) {
      return null;
    }
    if (store.filters().query.trim()) {
      return t("usage.query.matching", {
        shown: formatNumber(matchedSessions(store)),
        total: formatNumber(total),
      });
    }
    return total === store.report.displaySessionCount()
      ? null
      : t("usage.query.inRange", { total: formatNumber(total) });
  });
}
