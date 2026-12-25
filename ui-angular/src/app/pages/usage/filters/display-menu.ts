import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import currency from "@carbon/icons/es/currency/16.js";
import hashtag from "@carbon/icons/es/hashtag/16.js";
import adjust from "@carbon/icons/es/settings--adjust/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { SwitchIndicator } from "../../../shared/ui/switch-indicator";
import { UsagePageStore } from "../state/usage-page.store";

/** What the charts count. */
@Component({
  selector: "app-usage-metric-choice",
  imports: [IconDirective, TranslatePipe],
  template: `
    @for (metric of metrics; track metric.value) {
      <button
        type="button"
        data-form-control
        [attr.aria-pressed]="store.display().chartMode === metric.value"
        (click)="store.changeDisplay({ chartMode: metric.value })"
      >
        <svg [appIcon]="metric.icon"></svg>
        {{ metric.labelKey | t }}
      </button>
    }
  `,
  host: {
    class: "usage-display-menu__metric",
    role: "group",
    "[attr.aria-label]": "label()",
  },
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      display: grid;
      flex: none;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      padding: 4px 4px 6px;
    }

    button {
      display: inline-flex;
      gap: 8px;
      align-items: center;
      justify-content: center;
      height: 34px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      font-weight: 500;
      cursor: var(--cursor-action);

      &:hover {
        background: var(--surface-hover);
        color: var(--text);
      }

      &[aria-pressed="true"] {
        border-color: transparent;
        background: var(--menu-selected);
        color: var(--text-strong);
      }
    }

    svg {
      width: 15px;
      height: 15px;
    }

    @media (forced-colors: active) {
      button[aria-pressed="true"] {
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetricChoice {
  protected readonly store = inject(UsagePageStore);
  protected readonly label = () => t("usage.display.metric");
  protected readonly metrics = [
    { value: "tokens", labelKey: "usage.metrics.tokens", icon: hashtag },
    { value: "cost", labelKey: "usage.metrics.cost", icon: currency },
  ] as const;
}

type Choice<T extends string> = {
  readonly value: T;
  readonly label: string;
  readonly title?: string;
};

function choices<T extends string>(
  id: string,
  label: string,
  value: T,
  options: readonly Choice<T>[],
  choose: (value: T) => void,
): MenuItem {
  return {
    id,
    label,
    class: "usage-display-menu__setting",
    details: options.find((option) => option.value === value)?.label,
    children: options.map((option) => ({
      id: `${id}:${option.value}`,
      label: option.label,
      title: option.title,
      type: "radio",
      checked: option.value === value,
      onSelect: () => choose(option.value),
    })),
  };
}

/** How the page counts and shows the same usage. */
@Component({
  selector: "app-usage-display-menu",
  imports: [IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      appIconButton
      class="usage-display-menu__trigger"
      [size]="phone() ? 36 : 32"
      [icon]="adjust"
      [label]="'usage.display.title' | t"
      [appMenuTrigger]="menu"
    ></button>
    <app-menu
      #menu
      panelClass="usage-display-menu__panel"
      placement="bottom-end"
      [label]="'usage.display.title' | t"
      [items]="items"
    />
  `,
  styleUrl: "./menus.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "usage-display-menu", "[style.display]": "'inline-flex'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisplayMenu {
  /** A phone has no room to keep the filters on top. */
  readonly phone = input(false, { transform: flag });
  private readonly store = inject(UsagePageStore);
  protected readonly adjust = adjust;

  protected readonly items = computed((): MenuEntry[] => {
    const { store } = this;
    const { dailyChartMode, headerPinned } = store.display();
    const { timeZone, scope } = store.filters();
    const entries: MenuEntry[] = [
      { kind: "content", id: "metric", content: { component: MetricChoice } },
      { kind: "separator", id: "metric-end" },
      choices(
        "breakdown",
        t("usage.display.breakdown"),
        dailyChartMode,
        [
          { value: "total", label: t("usage.daily.total") },
          { value: "by-type", label: t("usage.daily.byType") },
          { value: "by-provider", label: t("usage.daily.byProvider") },
        ],
        (value) => store.changeDisplay({ dailyChartMode: value }),
      ),
      choices(
        "timeZone",
        t("usage.filters.timeZone"),
        timeZone,
        [
          { value: "local", label: t("usage.filters.timeZoneLocal") },
          { value: "utc", label: t("usage.filters.timeZoneUtc") },
        ],
        (value) => store.changeScope({ timeZone: value }),
      ),
      choices(
        "scope",
        t("usage.display.sessions"),
        scope,
        [
          {
            value: "instance",
            label: t("usage.scope.instance"),
            title: t("usage.scope.instanceHint"),
          },
          { value: "family", label: t("usage.scope.family"), title: t("usage.scope.familyHint") },
        ],
        (value) => store.changeScope({ scope: value }),
      ),
    ];
    if (!this.phone()) {
      entries.push(
        { kind: "separator", id: "pin-start" },
        {
          id: "pin",
          label: t("usage.display.pin"),
          type: "checkbox",
          checked: headerPinned,
          closeOnSelect: false,
          class: "oc-menu-item--switch usage-display-menu__setting",
          details: { component: SwitchIndicator, inputs: { checked: headerPinned } },
          onSelect: () => store.toggleHeaderPinned(),
        },
      );
    }
    return entries;
  });
}
