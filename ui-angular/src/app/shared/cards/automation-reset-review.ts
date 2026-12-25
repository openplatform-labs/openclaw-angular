import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { AutomationResetReview } from "../../pages/cron/state/automation-reset-review";
import { CdsButton } from "../carbon/elements/button";
import { InlineAlert } from "../ui/inline-alert";

type PausedJob = ReturnType<AutomationResetReview["jobs"]>[number];

/**
 * The automations that a reset of the OpenClaw ID paused, with the way to turn them on again. It
 * shows nothing while there are none, and keeps its list current while it exists.
 */
@Component({
  selector: "app-automation-reset-review",
  imports: [CdsButton, InlineAlert, TranslatePipe],
  providers: [AutomationResetReview],
  template: `
    @if (review.visible()) {
      <section
        data-test-id="automation-reset-review"
        [attr.aria-label]="'attention.resetReview' | t"
      >
        @if (review.result(); as result) {
          <app-inline-alert
            dismissible
            data-test-id="automation-reset-result"
            [tone]="result.skipped.length ? 'warning' : 'success'"
            (dismiss)="review.dismissResult()"
          >
            {{
              "openclawId.automationsResult"
                | t
                  : {
                      enabled: "" + result.enabled,
                      disabled: "" + result.disabled,
                      skipped: "" + result.skipped.length,
                    }
            }}
            @if (result.skipped.length) {
              <ul>
                @for (job of result.skipped; track $index) {
                  <li>
                    <strong>{{ job.name }}</strong> —
                    {{ "openclawId.automationsSkipped." + job.reason | t }}
                  </li>
                }
              </ul>
            }
          </app-inline-alert>
        }
        @if (review.error(); as error) {
          <app-inline-alert tone="danger">
            {{
              (error === "load"
                ? "openclawId.automationsLoadError"
                : "openclawId.automationsRestoreError"
              ) | t
            }}
            @if (error === "load") {
              <cds-button data-alert-action kind="tertiary" size="sm" (click)="refresh()">
                {{ "common.retry" | t }}
              </cds-button>
            }
          </app-inline-alert>
        }
        @if (review.jobs().length) {
          <app-inline-alert tone="warning" role="note">
            <strong class="heading">{{ heading() }}</strong>
            @if (review.hasEligible()) {
              {{ "openclawId.automationsExplain" | t }}
            }
            <ul data-test-id="automation-reset-jobs">
              @for (job of review.jobs(); track job.id) {
                <li>
                  <strong>{{ job.name }}</strong> — {{ status(job) | t }}
                </li>
              }
            </ul>
            @if (review.needsVerification()) {
              <cds-button
                data-alert-action
                data-test-id="automation-reset-retry"
                kind="tertiary"
                size="sm"
                [disabled]="review.busy()"
                (click)="refresh()"
              >
                <span aria-hidden="true">{{ "common.retry" | t }}</span>
                <span class="sr-only">{{ "openclawId.automationsRetryVerification" | t }}</span>
              </cds-button>
            }
            @if (review.hasEligible()) {
              <cds-button
                data-alert-action
                data-test-id="automation-reset-restore"
                size="sm"
                [disabled]="!review.canRestore()"
                (click)="restore()"
              >
                {{ review.restoreLabel() }}
              </cds-button>
            }
          </app-inline-alert>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;

      &:empty {
        display: none;
      }
    }

    section {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .heading {
      display: block;
    }

    ul {
      max-height: 12rem;
      margin: var(--space-2) 0 0;
      padding-inline-start: var(--space-4);
      overflow-y: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationResetReviewPanel {
  protected readonly review = inject(AutomationResetReview);
  protected readonly heading = computed(() => {
    const count = this.review.jobs().length;
    return t(count === 1 ? "attention.resetPausedOne" : "attention.resetPaused", {
      count: String(count),
    });
  });

  protected refresh(): void {
    if (!this.review.busy()) {
      void this.review.refresh();
    }
  }

  protected restore(): void {
    if (this.review.canRestore()) {
      void this.review.restore();
    }
  }

  protected status(job: PausedJob): string {
    if (job.recreate) {
      return "openclawId.automationRecreate";
    }
    switch (job.blocked) {
      case "unknown":
        return "openclawId.automationUnverified";
      case "admin":
        return "openclawId.automationAdminRequired";
      default:
        return job.wasEnabled ? "openclawId.automationWasOn" : "openclawId.automationWasOff";
    }
  }
}
