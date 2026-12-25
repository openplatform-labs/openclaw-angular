import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { DATE_PRESETS, presetRange, selectedPreset } from "../filters/date-presets";
import { DateRange } from "../filters/date-range";
import { DisplayMenu } from "../filters/display-menu";
import { FilterMenu } from "../filters/filter-menu";
import { FilterSheet } from "../filters/filter-sheet";
import { UsagePageStore } from "../state/usage-page.store";
import { UsageAgentScope } from "./agent-scope";

/** The range of the report, its filters and how it is shown. */
@Component({
  selector: "app-usage-toolbar",
  imports: [
    DateRange,
    DisplayMenu,
    FilterMenu,
    FilterSheet,
    RefreshButton,
    SettingsSegmentedButtons,
    TranslatePipe,
    UsageAgentScope,
  ],
  template: `
    <app-settings-segmented-buttons
      class="usage-presets"
      [label]="'usage.filters.rangeTitle' | t"
      [options]="presets()"
      [value]="preset()"
      (valueChange)="applyPreset($event)"
      (reselect)="applyPreset($event)"
    />
    @if (phone()) {
      <div class="usage-toolbar__row">
        <app-usage-agent-scope />
        <app-usage-display-menu phone />
        <app-usage-filter-sheet [active]="active()" />
      </div>
    } @else {
      <app-usage-date-range />
      <div class="usage-view-options">
        <app-usage-filter-menu />
        <app-usage-display-menu />
        <app-refresh-button
          [label]="'common.refresh' | t"
          [busy]="store.manualRefreshPending()"
          [disabled]="store.loading()"
          (refresh)="store.refresh()"
        />
      </div>
    }
  `,
  host: { class: "usage-toolbar", "[class.usage-toolbar--phone]": "phone()" },
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    :host(.usage-toolbar--phone) {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    .usage-view-options,
    .usage-toolbar__row {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: flex-end;
      min-width: 0;
      margin-inline-start: auto;
    }

    .usage-toolbar__row {
      width: 100%;
    }

    app-usage-agent-scope {
      min-width: 0;
      margin-inline-end: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageToolbar {
  readonly phone = input(false);
  protected readonly store = inject(UsagePageStore);

  protected readonly presets = computed(() =>
    DATE_PRESETS.map(({ value, labelKey }) => ({ value: value as string, label: t(labelKey) })),
  );
  protected readonly preset = computed(() => {
    const { startDate, endDate, timeZone } = this.store.filters();
    return selectedPreset({ startDate, endDate, timeZone });
  });
  protected readonly active = computed(() => {
    const { creatorKey, query, queryDraft } = this.store.filters();
    return Boolean(!this.preset() || creatorKey !== null || query.trim() || queryDraft.trim());
  });

  /** Also for the selected one: after midnight the same words mean other days. */
  protected applyPreset(preset: string): void {
    this.store.changeDates(presetRange(preset, this.store.filters().timeZone));
  }
}
