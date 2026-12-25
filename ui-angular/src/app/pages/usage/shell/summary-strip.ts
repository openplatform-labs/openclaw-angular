import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import chevron from "@carbon/icons/es/chevron--down/16.js";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { formatHeadlineCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { Button } from "../../../shared/ui/button";
import { UsagePageStore } from "../state/usage-page.store";
import { exportItems } from "./export-items";

/** The totals of the report. */
@Component({
  selector: "app-usage-summary-strip",
  imports: [Button, IconDirective, Menu, MenuTrigger, Tooltip, TranslatePipe],
  template: `
    @for (badge of badges(); track badge.labelKey) {
      <div class="usage-metric-badge">
        <strong>{{ badge.value }}</strong>
        <small>
          {{ badge.labelKey | t }}
          @if (badge.incomplete) {
            <button
              #hint
              id="usage-summary-hint-cost"
              type="button"
              class="usage-summary-hint"
              [attr.aria-label]="badge.labelKey | t"
              [appTooltip]="'usage.overview.missingCostHint' | t"
              [appTooltipOptions]="{ openOnClick: true }"
              (click)="hint.focus()"
            >
              ?
            </button>
          }
        </small>
      </div>
    }
    @if (!phone() || notice()) {
      <div class="usage-summary-strip__actions">
        <span class="usage-partial-notice" [class.usage-partial-notice--off]="!notice()">
          <button
            type="button"
            class="usage-partial-notice__chip"
            [appTooltip]="notice()"
            [appTooltipOptions]="{ openOnClick: true }"
          >
            {{ "usage.partialShort" | t }}
          </button>
        </span>
        @if (!phone()) {
          <button
            appButton
            type="button"
            kind="tertiary"
            class="usage-export"
            [busy]="store.exporting()"
            [appMenuTrigger]="menu"
          >
            {{ "usage.export.label" | t }}
            <svg [appIcon]="chevron"></svg>
          </button>
          <app-menu
            #menu
            panelClass="usage-export-menu"
            placement="bottom-end"
            [label]="'usage.export.label' | t"
            [items]="exports"
          />
        }
      </div>
    }
  `,
  host: { class: "usage-summary-strip" },
  styleUrl: "./summary-strip.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummaryStrip {
  /** The actions of the page are in the header of the phone. */
  readonly phone = input(false);
  protected readonly store = inject(UsagePageStore);
  private readonly i18n = inject(I18nService);
  protected readonly chevron = chevron;

  protected readonly badges = computed(() => {
    this.i18n.locale();
    const totals = this.store.report.displayTotals();
    const none = t("usage.common.emptyValue");
    return [
      {
        labelKey: "usage.metrics.tokens",
        value: totals ? formatUsageTokens(totals.totalTokens) : none,
      },
      {
        labelKey: "usage.metrics.cost",
        value: totals ? formatHeadlineCost(totals) : none,
        incomplete: (totals?.missingCostEntries ?? 0) > 0,
      },
      {
        labelKey: "usage.overview.sessions",
        value: totals ? formatNumber(this.store.report.displaySessionCount()) : none,
      },
    ];
  });
  /** Why the totals are not final, or an empty text. */
  protected readonly notice = computed(
    () =>
      this.store.partialNotice() ??
      (this.store.cacheRefresh() === "complete" ? "" : t("usage.refreshingNotice")),
  );
  protected readonly exports = () => exportItems(this.store);
}
