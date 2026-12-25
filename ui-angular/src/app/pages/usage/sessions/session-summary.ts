import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { InsightList } from "../charts/insight-list";
import { type IntervalLogs, sessionBadges, sessionSummary } from "./session-summary.model";

/** The figures of a session, or of the selected part of its time. */
@Component({
  selector: "app-usage-session-summary",
  imports: [CdsTag, InsightList, TranslatePipe],
  template: `
    @if (summary(); as summary) {
      @if (badges().length > 0) {
        <div class="usage-badges">
          @for (badge of badges(); track badge) {
            <cds-tag size="sm" type="gray">{{ badge }}</cds-tag>
          }
        </div>
      }
      <div class="session-summary-grid">
        @for (card of summary.cards; track card.labelKey) {
          <div class="session-summary-card">
            <div class="session-summary-title">{{ card.labelKey | t }}</div>
            <div class="session-summary-value">{{ card.value }}</div>
            <div class="session-summary-meta">
              {{ card.meta }}
              @if (card.note) {
                <br />{{ card.note }}
              }
            </div>
          </div>
        }
      </div>
      <div class="usage-insights-grid">
        <app-usage-insight-list
          [heading]="'usage.overview.topTools' | t"
          [items]="summary.toolItems"
          [emptyText]="'usage.overview.noToolCalls' | t"
        />
        <app-usage-insight-list
          [heading]="'usage.details.modelMix' | t"
          [items]="summary.modelItems"
          [emptyText]="'usage.overview.noModelData' | t"
        />
      </div>
    } @else {
      <div class="usage-empty-block">{{ "usage.details.noUsageData" | t }}</div>
    }
  `,
  styleUrl: "./session-summary.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSummary {
  readonly session = input.required<UsageSessionEntry>();
  /** The usage of the selected part, when there is one. */
  readonly intervalUsage = input<UsageSessionEntry["usage"] | null>(null);
  readonly intervalLogs = input<IntervalLogs>();

  private readonly i18n = inject(I18nService);
  protected readonly badges = computed(() => sessionBadges(this.session()));
  protected readonly summary = computed(() => {
    this.i18n.locale();
    const usage = this.intervalUsage() ?? this.session().usage;
    return usage ? sessionSummary(usage, this.intervalLogs()) : null;
  });
}
