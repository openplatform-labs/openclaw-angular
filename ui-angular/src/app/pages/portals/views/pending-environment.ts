import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import type { PendingEnvironmentView, PortalsModel } from "../state/portals-model";

const TITLES: Record<PendingEnvironmentView["state"], string> = {
  starting: "portalsPage.environmentStarting",
  "waiting-for-app": "portalsPage.waitingForApp",
  stopping: "portalsPage.environmentStopping",
  unavailable: "portalsPage.environmentUnavailable",
  "status-failed": "portalsPage.environmentStatusFailed",
};

/** The device that the app of the portal is going to run on. */
@Component({
  selector: "app-portals-pending-environment",
  imports: [CdsButton, TranslatePipe],
  template: `
    @if (model().environment(); as environment) {
      <section class="portals-empty" role="status" aria-live="polite">
        <div class="portals-empty__title">{{ titles[environment.state] | t }}</div>
        @if (environment.detail) {
          <p>{{ environment.detail }}</p>
        }
        @if (environment.canCheckAgain) {
          <cds-button
            size="sm"
            kind="tertiary"
            [disabled]="checking()"
            (click)="model().checkAgain()"
            >{{ "portalsPage.checkAgain" | t }}</cds-button
          >
        }
      </section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalsPendingEnvironment {
  readonly model = input.required<PortalsModel>();

  protected readonly titles = TITLES;
  protected readonly checking = computed(() => this.model().environmentLoading());
}
