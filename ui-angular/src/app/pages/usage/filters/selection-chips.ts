import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { t } from "@ui/lib/reactive/i18n.ts";
import { usageSessionKeyLabel, usageSessionName } from "@ui/pages/usage/helpers.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { UsagePageStore } from "../state/usage-page.store";
import { FilterChip } from "./chip";

/** The days and sessions that are selected in the charts and in the list. */
@Component({
  selector: "app-usage-selection-chips",
  imports: [CdsButton, FilterChip, TranslatePipe],
  template: `
    @if (days(); as label) {
      <app-usage-chip
        class="filter-chip"
        [removeLabel]="'usage.filters.removeDays' | t"
        (remove)="store.clearDays()"
      >
        <span class="filter-chip-label">{{ "usage.filters.days" | t }}: {{ label }}</span>
      </app-usage-chip>
    }
    @if (sessions(); as chip) {
      <app-usage-chip
        class="filter-chip"
        [attr.title]="chip.name"
        [removeLabel]="'usage.filters.removeSession' | t"
        (remove)="store.clearSessions()"
      >
        <span class="filter-chip-label">{{ "usage.filters.session" | t }}: {{ chip.label }}</span>
      </app-usage-chip>
    }
    @if (days() && sessions()) {
      <cds-button kind="ghost" size="sm" (click)="store.clearSelections()">{{
        "usage.filters.clearAll" | t
      }}</cds-button>
    }
  `,
  host: { class: "active-filters" },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    :host:not(:has(app-usage-chip)) {
      display: none;
    }

    app-usage-chip {
      border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
      background: color-mix(in srgb, var(--accent) 10%, transparent);
    }

    .filter-chip-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectionChips {
  protected readonly store = inject(UsagePageStore);

  protected readonly days = computed(() => {
    const { selectedDays } = this.store.filters();
    return selectedDays.length > 1
      ? t("usage.filters.daysCount", { count: String(selectedDays.length) })
      : selectedDays[0];
  });
  protected readonly sessions = computed(() => {
    const [key, ...others] = this.store.filters().selectedSessions;
    if (key === undefined) {
      return null;
    }
    if (others.length > 0) {
      const count = String(others.length + 1);
      return { label: t("usage.filters.sessionsCount", { count }), name: undefined };
    }
    const rows = this.store.result()?.overview?.selectedRows ?? this.store.sessions();
    const session = rows.find((row) => row.key === key);
    const name = usageSessionName(session);
    const label = name ?? usageSessionKeyLabel(key);
    // A key without its session is only good enough to tell it from another one.
    const limit = session ? 20 : 8;
    return {
      label: label.length > limit ? `${truncateUtf16Safe(label, limit)}…` : label,
      name,
    };
  });
}
