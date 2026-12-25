import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerProviderUsageEnglish } from "@ui/i18n/locales/en-provider-usage.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { ProviderUsageDetails } from "../../pages/model-providers/state/status-presentation";
import { flag } from "../carbon/carbon-element";
import {
  billingRow,
  costFact,
  costRows,
  costTokens,
  usageLimitGroups,
} from "./provider-usage-facts";
import { StepSparkline } from "./step-sparkline";

export type { ProviderUsageDetails };

registerEnglishCatalog(registerProviderUsageEnglish);

/**
 * What is left of a provider's limits, and what it cost. `compact` leaves the breakdown out:
 *
 *     <app-provider-usage [usage]="card.usage" compact />
 */
@Component({
  selector: "app-provider-usage",
  imports: [StepSparkline, TranslatePipe],
  templateUrl: "./provider-usage-panel.html",
  styleUrl: "./provider-usage-panel.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderUsagePanel {
  readonly usage = input.required<ProviderUsageDetails>();
  readonly compact = input(false, { transform: flag });

  protected readonly error = computed(() => {
    const { error } = this.usage();
    return error ? formatUiExternalText(error) : "";
  });
  protected readonly groups = computed(() => usageLimitGroups(this.usage().windows));
  protected readonly billing = computed(() => (this.usage().billing ?? []).map(billingRow));
  protected readonly cost = computed(() => {
    const history = this.usage().costHistory;
    return history?.daily.length
      ? {
          days: history.daily.map((day) => day.amount),
          fact: costFact(history),
          rows: costRows(history),
          tokens: costTokens(history),
        }
      : null;
  });
}
