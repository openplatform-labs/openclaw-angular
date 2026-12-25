import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import type { MenuEntry, MenuSelectEvent } from "../../../shared/floating/menu-types";
import { Button } from "../../../shared/ui/button";
import { SearchField } from "../../../shared/ui/search-field";
import type { CronProps } from "../cron-props";
import { RUN_DELIVERY_LABELS, RUN_STATUS_LABELS } from "./run-text";

const OPTION = "option:";
const CLEAR = "command:clear";

type FilterOption<Value extends string> = { readonly value: Value; readonly label: string };

/** Several choices out of a short list. Its button says what is chosen. */
@Component({
  selector: "app-cron-run-filter",
  imports: [Button, IconDirective, Menu, MenuTrigger],
  template: `
    <button
      appButton
      type="button"
      kind="ghost"
      class="cron-filter-dropdown__trigger"
      [appMenuTrigger]="menu"
      [attr.aria-label]="heading() + ' ' + spokenSummary()"
      [title]="heading()"
    >
      <span>{{ summary() }}</span><svg [appIcon]="chevronDown"></svg>
    </button>
    <app-menu
      #menu
      placement="bottom-start"
      [label]="heading()"
      [items]="items()"
      (itemSelect)="select($event)"
    />
  `,
  host: { class: "cron-filter-dropdown", "[attr.data-filter]": "filter()" },
  styles: `
    @media (max-width: 560px) {
      .cron-filter-dropdown__trigger {
        padding-inline: 8px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronRunFilter<Value extends string> {
  readonly filter = input.required<string>();
  readonly heading = input.required<string>();
  /** Shown while nothing is chosen. */
  readonly allLabel = input.required<string>();
  readonly options = input.required<readonly FilterOption<Value>[]>();
  readonly selected = input.required<readonly Value[]>();
  readonly selectedChange = output<Value[]>();

  protected readonly chevronDown = chevronDown;
  /** Changes at once, so that a second quick choice builds on the first. */
  private readonly chosen = linkedSignal(() => this.selected());
  private readonly labels = computed(() =>
    this.options()
      .filter(({ value }) => this.chosen().includes(value))
      .map(({ label }) => label),
  );
  protected readonly summary = computed(() => {
    const labels = this.labels();
    if (labels.length === 0) return this.allLabel();
    return labels.length <= 2 ? labels.join(", ") : `${labels[0]} +${labels.length - 1}`;
  });
  protected readonly spokenSummary = computed(() => {
    const labels = this.labels();
    if (labels.length <= 2) return this.summary();
    const list = new Intl.ListFormat(getLocale(), { style: "long", type: "conjunction" });
    return `${this.summary()} (${list.format(labels)})`;
  });
  protected readonly items = computed((): readonly MenuEntry[] => [
    ...this.options().map(({ value, label }) => ({
      id: `${OPTION}${value}`,
      label,
      type: "checkbox" as const,
      checked: this.chosen().includes(value),
      closeOnSelect: false,
    })),
    { kind: "separator", id: "separator" },
    { id: CLEAR, label: t("cron.runs.clear"), disabled: this.chosen().length === 0 },
  ]);

  protected select({ detail }: MenuSelectEvent): void {
    if (detail.id === CLEAR) {
      this.choose([]);
      return;
    }
    const option = this.options().find(({ value }) => detail.id === `${OPTION}${value}`);
    if (!option) return;
    const chosen = this.chosen();
    this.choose(
      chosen.includes(option.value)
        ? chosen.filter((value) => value !== option.value)
        : [...chosen, option.value],
    );
  }

  private choose(values: Value[]): void {
    this.chosen.set(values);
    this.selectedChange.emit(values);
  }
}

export type CronRunFilterProps = Pick<
  CronProps,
  "runsQuery" | "runsStatuses" | "runsDeliveryStatuses" | "runsSortDir" | "onRunsFiltersChange"
>;

/** The search, the filters and the order of the history. */
@Component({
  selector: "app-cron-run-filters",
  imports: [Button, CronRunFilter, IconDirective, Menu, MenuTrigger, SearchField, TranslatePipe],
  template: `
    <app-search-field
      size="sm"
      class="cron-run-filter-search"
      [label]="'cron.runs.searchRuns' | t"
      [placeholder]="'cron.runs.searchPlaceholder' | t"
      [query]="props().runsQuery"
      (queryChange)="props().onRunsFiltersChange({ cronRunsQuery: $event })"
    />
    <app-cron-run-filter
      filter="status"
      [heading]="'cron.runs.status' | t"
      [allLabel]="'cron.runs.allStatuses' | t"
      [options]="statuses()"
      [selected]="props().runsStatuses"
      (selectedChange)="props().onRunsFiltersChange({ cronRunsStatuses: $event })"
    />
    <app-cron-run-filter
      filter="delivery"
      [heading]="'cron.runs.delivery' | t"
      [allLabel]="'cron.runs.allDelivery' | t"
      [options]="deliveries()"
      [selected]="props().runsDeliveryStatuses"
      (selectedChange)="props().onRunsFiltersChange({ cronRunsDeliveryStatuses: $event })"
    />
    <div class="cron-filter-dropdown" data-filter="sort">
      <button
        appButton
        type="button"
        kind="ghost"
        class="cron-filter-dropdown__trigger"
        [appMenuTrigger]="sort"
        [attr.aria-label]="('cron.jobs.sort' | t) + ' ' + sortLabel()"
        [title]="'cron.jobs.sort' | t"
      >
        <span>{{ sortLabel() }}</span><svg [appIcon]="chevronDown"></svg>
      </button>
      <app-menu
        #sort
        placement="bottom-start"
        [label]="'cron.jobs.sort' | t"
        [items]="orders()"
        (itemSelect)="chooseOrder($event)"
      />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }

    :host([hidden]) {
      display: none;
    }

    .cron-run-filter-search {
      flex: 1 1 220px;
    }

    /* The three buttons fit into one line below the search. */
    @media (max-width: 560px) {
      :host {
        column-gap: 0;
      }

      .cron-run-filter-search {
        flex-basis: 100%;
      }

      .cron-filter-dropdown__trigger {
        padding-inline: 8px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronRunFilters {
  readonly props = input.required<CronRunFilterProps>();

  protected readonly chevronDown = chevronDown;
  protected readonly statuses = computed(() =>
    Array.from(RUN_STATUS_LABELS, ([value, label]) => ({ value, label: t(label) })),
  );
  protected readonly deliveries = computed(() =>
    Array.from(RUN_DELIVERY_LABELS, ([value, label]) => ({ value, label: t(label) })),
  );
  protected readonly sortLabel = computed(() =>
    t(this.props().runsSortDir === "asc" ? "cron.runs.oldestFirst" : "cron.runs.newestFirst"),
  );
  protected readonly orders = computed((): readonly MenuEntry[] => {
    const { runsSortDir } = this.props();
    return [
      {
        id: "desc",
        type: "radio",
        label: t("cron.runs.newestFirst"),
        checked: runsSortDir === "desc",
      },
      {
        id: "asc",
        type: "radio",
        label: t("cron.runs.oldestFirst"),
        checked: runsSortDir === "asc",
      },
    ];
  });

  protected chooseOrder({ detail: { id } }: MenuSelectEvent): void {
    if (id === "asc" || id === "desc") {
      this.props().onRunsFiltersChange({ cronRunsSortDir: id });
    }
  }
}
