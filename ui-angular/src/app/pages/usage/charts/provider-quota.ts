import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ProviderUsageSummary } from "@ui/pages/usage/data-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ProviderUsagePanel } from "../../../shared/model/provider-usage-panel";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** What is left of the plans of the providers. Independent of the filters of the page. */
@Component({
  selector: "app-usage-provider-quota",
  imports: [InlineAlert, ProviderUsagePanel, SettingsSection, TranslatePipe],
  template: `
    @if (providers().length > 0) {
      <app-settings-section
        [heading]="'usage.providerUsage.title' | t"
        [description]="'usage.providerUsage.subtitle' | t"
        [count]="providers().length"
      >
        @if (stalled() || unavailable()) {
          <app-inline-alert data-section-notice class="usage-callout" tone="warning">
            {{ noticeKey() | t }}
          </app-inline-alert>
        }
        <div class="provider-usage-grid">
          @for (provider of providers(); track provider.provider) {
            <article class="provider-usage-card">
              <div class="provider-usage-card__header">
                <div>
                  <h3 class="provider-usage-card__name">{{ provider.displayName }}</h3>
                  <div class="provider-usage-card__id">{{ provider.provider }}</div>
                </div>
                @if (provider.plan) {
                  <span class="provider-usage-plan" [attr.title]="provider.plan">{{
                    provider.plan
                  }}</span>
                }
              </div>
              <app-provider-usage [usage]="provider" />
            </article>
          }
        </div>
      </app-settings-section>
    } @else if (stalled() || unavailable()) {
      <app-inline-alert class="usage-callout" tone="warning">{{
        noticeKey() | t
      }}</app-inline-alert>
    }
  `,
  styleUrl: "./provider-quota.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderQuota {
  readonly providers = input.required<readonly ProviderUsageSummary["providers"][number][]>();
  readonly unavailable = input(false);
  /** Some providers did not answer, and the page has stopped asking. */
  readonly stalled = input(false);

  protected noticeKey(): string {
    return this.stalled() ? "usage.providerUsage.stalled" : "usage.providerUsage.unavailable";
  }
}
