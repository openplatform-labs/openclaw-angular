import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import type { SessionsUsageAggregates } from "@openclaw-src/shared/usage-types.ts";
import { formatPartialCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { creatorLabel } from "../filters/creator-options";
import { type CreatorRow, CreatorTable } from "./creator-table";
import type { UsageMetric } from "./daily-chart.model";

type CreatorGroup = NonNullable<SessionsUsageAggregates["byCreator"]>[number];

const TOP = 8;

/** Usage by who created the sessions. A row filters the page by its creator. */
@Component({
  selector: "app-usage-creators",
  imports: [CreatorTable, SettingsSection, TranslatePipe],
  template: `
    @if (visible()) {
      <app-settings-section
        [heading]="'usage.creators.title' | t"
        [description]="'usage.creators.description' | t"
      >
        <div class="usage-creators">
          <app-usage-creator-table
            [rows]="topRows()"
            [metric]="metric()"
            (creatorSelect)="creatorSelect.emit($event)"
          />
          @if (moreRows().length > 0) {
            <details class="usage-creators-more">
              <summary>{{ "usage.creators.more" | t: { count: "" + moreRows().length } }}</summary>
              <app-usage-creator-table
                [rows]="moreRows()"
                [metric]="metric()"
                (creatorSelect)="creatorSelect.emit($event)"
              />
            </details>
          }
        </div>
      </app-settings-section>
    }
  `,
  styleUrl: "./creators.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageCreators {
  readonly groups = input.required<readonly CreatorGroup[]>();
  readonly selectedKey = input.required<string | null>();
  readonly metric = input.required<UsageMetric>();
  readonly creatorSelect = output<string>();

  private readonly i18n = inject(I18nService);
  /** A single creator would only repeat the totals of the page. */
  protected readonly visible = computed(
    () => this.groups().length > 1 || this.selectedKey() !== null,
  );
  private readonly rows = computed(() => {
    this.i18n.locale();
    const value = ({ totals }: CreatorGroup) =>
      this.metric() === "tokens" ? totals.totalTokens : totals.totalCost;
    const total = this.groups().reduce((sum, group) => sum + value(group), 0);
    return this.groups()
      .map((group): CreatorRow & { readonly value: number } => ({
        key: group.key,
        actor: group.actor,
        label: creatorLabel(group),
        value: value(group),
        share: `${total > 0 ? (value(group) / total) * 100 : 0}%`,
        tokens: formatUsageTokens(group.totals.totalTokens),
        cost: formatPartialCost(group.totals.totalCost, group.totals.missingCostEntries > 0),
        sessionCount: group.sessionCount,
        selected: group.key === this.selectedKey(),
      }))
      .toSorted(
        (a, b) =>
          Number(!a.actor) - Number(!b.actor) ||
          b.value - a.value ||
          a.label.localeCompare(b.label),
      );
  });
  protected readonly topRows = computed(() => this.rows().slice(0, TOP));
  protected readonly moreRows = computed(() => this.rows().slice(TOP));
}
