import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { DecisionReceiptDisplayV1 } from "@openclaw/gateway-protocol/schema/audit-run";
import { t } from "@ui/lib/reactive/i18n.ts";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { coverageLabel, evidenceTone, outcomeLabel } from "./run-labels";

/** What was decided, and how far that was enforced. */
@Component({
  selector: "app-receipt-badges",
  imports: [CdsTag],
  template: `
    @for (badge of badges(); track $index) {
      <span [attr.role]="labelled() ? 'img' : null" [attr.aria-label]="badge.description"
        ><cds-tag size="sm" [type]="badge.tone" [attr.data-value]="badge.value">{{
          badge.label
        }}</cds-tag></span
      >
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    span {
      display: inline-flex;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptBadges {
  readonly receipt = input.required<DecisionReceiptDisplayV1>();
  /** Says what each badge is about. Without it they are decoration of a link that says it. */
  readonly labelled = input(false);

  protected readonly badges = computed(() => {
    const { decision, enforcement } = this.receipt();
    return [
      { value: decision.outcome, label: outcomeLabel(decision.outcome), name: "outcomeLabel" },
      {
        value: enforcement.coverageState,
        label: coverageLabel(enforcement.coverageState),
        name: "classificationLabel",
      },
    ].map(({ value, label, name }) => ({
      value,
      label,
      tone: evidenceTone(value),
      description: this.labelled()
        ? `${t(`activity.runInspector.decisions.${name}`)}: ${label}`
        : null,
    }));
  });
}
