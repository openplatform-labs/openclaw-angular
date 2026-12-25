import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ProviderUsagePanel } from "../../../shared/model/provider-usage-panel";
import { accountCreditBalance, type AccountUsageReading } from "../state/account-usage";
import { hasProviderUsageDetails, type ProviderUsageDetails } from "../state/status-presentation";

/** What is left of the plan of one account. `charted` leaves out what the chart above shows. */
@Component({
  selector: "app-account-limits",
  imports: [ProviderUsagePanel, TranslatePipe],
  template: `
    @if (view(); as view) {
      @if (view.primary; as usage) {
        <app-provider-usage compact [usage]="usage" />
      }
      @if (view.plan; as plan) {
        <span class="model-providers__account-plan">{{ plan }}</span>
      }
      @if (view.details; as usage) {
        @if (charted()) {
          <app-provider-usage compact [usage]="usage" />
        } @else {
          <details class="model-providers__account-details">
            <summary>
              {{ "modelProviders.limits.accountDetails" | t
              }}{{ view.detailsPlan ? " · " + view.detailsPlan : "" }}
            </summary>
            <app-provider-usage compact [usage]="usage" />
          </details>
        }
      }
      @if (view.empty) {
        <span>{{ "modelProviders.noStats" | t }}</span>
      }
    } @else if (!charted() || (!reading().loading && reading().error === undefined)) {
      <span [class.error]="reading().error">{{
        reading().error || ((reading().loading ? "common.loading" : "modelProviders.noStats") | t)
      }}</span>
    }
  `,
  host: { class: "model-providers__account-limits" },
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      overflow-wrap: anywhere;
    }

    .model-providers__account-plan {
      font-size: var(--control-ui-text-xs);
      text-transform: capitalize;
    }

    summary {
      width: fit-content;
      border-radius: var(--radius-sm);
      font-size: var(--control-ui-text-xs);

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: 2px;
      }
    }

    details[open] > summary {
      margin-block-end: var(--space-2);
    }

    .error {
      color: var(--cds-text-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountLimits {
  readonly reading = input.required<AccountUsageReading>();
  readonly charted = input.required<boolean>();

  protected readonly view = computed(() => {
    const { snapshot } = this.reading();
    if (!snapshot) {
      return null;
    }
    const charted = this.charted();
    const balance = charted ? accountCreditBalance(snapshot) : undefined;
    const primary: ProviderUsageDetails = {
      windows: charted ? [] : snapshot.windows.filter((window) => !window.groupLabel),
      error: charted ? undefined : snapshot.error,
      summary: snapshot.summary,
    };
    const details: ProviderUsageDetails = {
      windows: snapshot.windows.filter((window) => window.groupLabel),
      billing: snapshot.billing?.filter((entry) => entry !== balance),
      costHistory: snapshot.costHistory,
    };
    const detailed = hasProviderUsageDetails(details);
    const plan = snapshot.plan || null;
    return {
      primary: hasProviderUsageDetails(primary) ? primary : null,
      plan: charted || !detailed ? plan : null,
      details: detailed ? details : null,
      detailsPlan: plan,
      empty: !plan && !hasProviderUsageDetails(snapshot),
    };
  });
}
