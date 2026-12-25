import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { ProviderQuota } from "../charts/provider-quota";
import { UsagePageStore } from "../state/usage-page.store";
import { UsageEmptyState } from "./empty-state";
import { UsageHeader } from "./usage-header";
import { UsageReportView } from "./usage-report";

/** The page below its title. */
@Component({
  selector: "app-usage-view",
  imports: [
    ProviderQuota,
    SettingsGroup,
    SettingsPage,
    TranslatePipe,
    UsageEmptyState,
    UsageHeader,
    UsageReportView,
  ],
  template: `
    <app-settings-page wide>
      <div class="usage-page">
        <app-usage-header [phone]="phone()" />
        @if (store.report.showSkeleton()) {
          <app-settings-group>
            <div class="usage-loading-card" role="status">
              <span class="sr-only">{{ "usage.loading.badge" | t }}</span>
              <div class="skeleton usage-skeleton-block--tall"></div>
              <div class="skeleton"></div>
              <div class="skeleton"></div>
            </div>
          </app-settings-group>
        } @else if (store.report.isEmpty()) {
          <app-usage-empty-state />
        }
        <app-usage-report />
        <app-usage-provider-quota
          [providers]="store.providerUsage()"
          [unavailable]="store.providerUsageUnavailable()"
          [stalled]="store.providerUsageStalled()"
        />
      </div>
    </app-settings-page>
  `,
  styles: `
    /* From ui/src/styles/usage.css. */
    :host {
      display: contents;
    }

    .usage-page {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-5);
      container-type: inline-size;

      > * {
        min-width: 0;
      }
    }

    .usage-loading-card {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      padding: var(--space-4);

      > .skeleton {
        min-height: 96px;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
      }

      > .usage-skeleton-block--tall {
        min-height: 128px;
      }
    }

    @media (max-width: 640px) {
      .usage-page {
        gap: 14px;
      }

      .usage-loading-card {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageView {
  readonly phone = input(false);
  protected readonly store = inject(UsagePageStore);
}
