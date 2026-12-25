import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { DecisionReceiptDisplayV1 } from "@openclaw/gateway-protocol/schema/audit-run";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ReceiptBadges } from "./receipt-badges";
import { RunMissingEvidence, RunRemediation } from "./run-evidence";
import { coverageDescription, type RunValue } from "./run-labels";
import { RunRef, RunValues } from "./run-values";

const named = (
  section: "values" | "decisions",
  name: string,
  value: string | number,
  ref?: RunValue["ref"],
): RunValue => ({ label: t(`activity.runInspector.${section}.${name}`), value, ref });

/** Everything the record says about one decision. */
@Component({
  selector: "app-receipt-detail",
  imports: [ReceiptBadges, RunMissingEvidence, RunRef, RunRemediation, RunValues, TranslatePipe],
  templateUrl: "./receipt-detail.html",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptDetail {
  readonly receipt = input.required<DecisionReceiptDisplayV1>();

  protected readonly action = computed(() => [
    named("values", "kind", this.receipt().action.family, "text"),
    named("values", "operation", this.receipt().action.operation, "text"),
  ]);
  protected readonly coverage = computed(() =>
    coverageDescription(this.receipt().enforcement.coverageState),
  );
  protected readonly outcome = computed(() => [
    named("decisions", "reasonLabel", this.receipt().decision.reasonCode, "mono"),
    named(
      "decisions",
      "occurredAtLabel",
      new Date(this.receipt().occurredAt).toLocaleString(getLocale()),
    ),
  ]);
  /** Only a verified producer is named. */
  protected readonly owner = computed(() => {
    const { provenance } = this.receipt();
    return provenance.state === "verified"
      ? [named("decisions", "durableOwnerLabel", provenance.producer, "text")]
      : undefined;
  });
  protected readonly subject = computed(() => {
    const principal = this.receipt().representedSubject?.principal;
    return (
      principal && [
        named("values", "kind", principal.kind, "text"),
        named("values", "principalReference", principal.principalRef, "mono"),
        named("values", "domainReference", principal.domainRef, "mono"),
      ]
    );
  });
  protected readonly evidence = computed(() => [
    named("decisions", "policyCountLabel", this.receipt().enforcement.policyCount),
    named("decisions", "grantCountLabel", this.receipt().enforcement.grantCount),
  ]);
}
