import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { createProviderProfiles, type ProviderProfilesInput } from "../state/provider-profiles";
import { AccountRow } from "./account-row";
import { AccountUsageChart } from "./account-usage-chart";

/** The accounts of a provider, in the order in which an agent tries them. */
@Component({
  selector: "app-provider-profiles",
  imports: [AccountRow, AccountUsageChart, Button, TranslatePipe],
  template: `
    @if (card().profiles.length > 0) {
      <section
        class="model-providers__profiles"
        [attr.id]="ordered() ? 'modelProviders.profileOrder.' + card().id : null"
        [attr.data-settings-info]="ordered() ? null : ''"
        [attr.aria-label]="('modelProviders.profiles.title' | t) + ': ' + card().displayName"
      >
        @if (profiles.explanations().length > 0 || profiles.resettable().length > 0) {
          <div class="heading">
            <div class="explanations">
              @for (explanation of profiles.explanations(); track explanation) {
                <span>{{ explanation }}</span>
              }
            </div>
            <div class="actions">
              @for (provider of profiles.resettable(); track provider) {
                <button
                  appButton
                  kind="ghost"
                  type="button"
                  [disabled]="!view().canMutate"
                  [attr.title]="blocked() ?? ('modelProviders.profiles.resetOrderHint' | t)"
                  (click)="profiles.resetOrder(provider)"
                >
                  {{ "modelProviders.profiles.resetOrder" | t }}
                </button>
              }
              @for (order of profiles.configOrders(); track order.provider) {
                <button
                  appButton
                  kind="ghost"
                  type="button"
                  [disabled]="order.disabled"
                  [attr.title]="
                    blocked() ??
                    ('modelProviders.profiles.clearConfigOrderHint'
                      | t: { provider: order.provider })
                  "
                  (click)="profiles.clearConfigOrder(order.provider)"
                >
                  {{ "modelProviders.profiles.clearConfigOrder" | t }}
                </button>
              }
            </div>
          </div>
        }
        @if (profiles.chart(); as chart) {
          <section
            appAccountUsageChart
            [attr.aria-label]="'modelProviders.limits.subscriptionLimits' | t"
            [chart]="chart"
            [profiles]="profiles"
          ></section>
        }
        @if (profiles.rows().length > 0) {
          <div class="model-providers__profile-list" role="list">
            @for (row of profiles.rows(); track row.profile.profileId) {
              <div
                appAccountRow
                [row]="row"
                [profiles]="profiles"
                [access]="view()"
                [keyAction]="keyAction()"
              ></div>
            }
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .model-providers__profiles {
      width: 100%;
      container: provider-profiles / inline-size;
    }

    .heading {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
      justify-content: space-between;
    }

    .explanations {
      display: grid;
      flex: 1 1 200px;
      gap: var(--space-1);
      min-width: 0;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      margin-inline-start: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderProfilesView {
  readonly card = input.required<ModelProviderCard>();
  readonly view = input.required<ProviderProfilesInput>();
  readonly keyAction = input<TemplateRef<unknown>>();

  protected readonly profiles = createProviderProfiles(() => ({
    ...this.view(),
    card: this.card(),
  }));
  protected readonly ordered = computed(() =>
    this.profiles
      .groups()
      .some(
        ({ stored, lock, complete, order }) => stored || (!lock && complete && order.length > 1),
      ),
  );
  protected readonly blocked = computed(() =>
    this.view().canMutate ? null : (this.view().mutationBlockedReason ?? ""),
  );
}
