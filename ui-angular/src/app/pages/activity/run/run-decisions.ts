import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  activityRunInspectorSelectorHref,
  type RunInspectorSelector,
  type RunInspectorState,
} from "@ui/pages/activity/run-inspector-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ReceiptBadges } from "./receipt-badges";
import { ReceiptDetail } from "./receipt-detail";
import { RunPagination } from "./run-evidence";
import { coverageLabel, outcomeLabel } from "./run-labels";

export type ReadyRunState = Extract<RunInspectorState, { status: "ready" }>;

/** The decisions of a run as a list, with the selected one in full below it. */
@Component({
  selector: "app-run-decisions",
  imports: [ReceiptBadges, ReceiptDetail, RunPagination, TranslatePipe],
  template: `
    <section class="run-inspector__section" aria-labelledby="run-inspector-decisions-heading">
      <h3 id="run-inspector-decisions-heading">
        {{ "activity.runInspector.decisions.heading" | t }}
      </h3>
      <p>{{ count() }}</p>
      <div class="run-inspector__warning" role="note">
        {{ "activity.runInspector.decisions.readOnly" | t }}
      </div>
      @if (receipts().length > 0) {
        <ol
          class="run-inspector__receipt-list"
          [attr.aria-label]="'activity.runInspector.decisions.listLabel' | t"
        >
          @for (item of receipts(); track item.receipt.selectorId) {
            <li>
              <a
                data-app-route
                [href]="item.href"
                [attr.aria-current]="item.receipt === selected() ? 'true' : null"
                [attr.aria-label]="item.label"
              >
                <span>{{ item.summary }}</span>
                <app-receipt-badges aria-hidden="true" [receipt]="item.receipt" />
              </a>
            </li>
          }
        </ol>
      }
      @if (state().result.nextDecisionCursor) {
        <app-run-pagination
          kind="decisions"
          [status]="state().decisionPageStatus"
          [disabled]="disabled()"
          (load)="loadMore.emit()"
        />
      } @else {
        <div class="run-inspector__pagination" role="note">
          {{ "activity.runInspector.decisions.bounded" | t }}
        </div>
      }
      @if (selected(); as receipt) {
        <app-receipt-detail [receipt]="receipt" />
      } @else if (selectorId()) {
        <div class="run-inspector__result-state" role="status">
          <h4>{{ "activity.runInspector.decisions.notFoundTitle" | t }}</h4>
          <p>{{ "activity.runInspector.decisions.notFoundDescription" | t }}</p>
          @if (firstPage(); as href) {
            <a data-app-route [href]="href">{{ "activity.runInspector.decisions.heading" | t }}</a>
          }
        </div>
      }
    </section>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunDecisions {
  readonly state = input.required<ReadyRunState>();
  readonly selector = input.required<RunInspectorSelector | null>();
  readonly selectorId = input.required<string | null>();
  readonly basePath = input.required<string>();
  readonly disabled = input(false);
  readonly loadMore = output<void>();

  private readonly displays = computed(() => this.state().result.decisionDisplays);
  protected readonly count = computed(() => {
    const { length } = this.displays();
    return length === 0
      ? t("activity.runInspector.decisions.none")
      : t("activity.runInspector.decisions.returned", { count: String(length) });
  });
  protected readonly selected = computed(() => {
    const id = this.selectorId();
    return id ? this.displays().find((receipt) => receipt.selectorId === id) : this.displays()[0];
  });
  protected readonly firstPage = computed(() => {
    const selector = this.selector();
    return selector ? activityRunInspectorSelectorHref(selector, this.basePath()) : undefined;
  });
  protected readonly receipts = computed(() => {
    const selector = this.selector();
    if (!selector) {
      return [];
    }
    return this.displays().map((receipt) => {
      const { action, decision, enforcement, selectorId } = receipt;
      const summary = action.summary ?? `${action.family} · ${action.operation}`;
      return {
        receipt,
        summary,
        href: activityRunInspectorSelectorHref(selector, this.basePath(), {
          id: selectorId,
          decisionCursor: this.state().receiptPageCursors.get(selectorId),
        }),
        label: t("activity.runInspector.decisions.inspectLabel", {
          summary,
          outcome: outcomeLabel(decision.outcome),
          classification: coverageLabel(enforcement.coverageState),
        }),
      };
    });
  });
}
