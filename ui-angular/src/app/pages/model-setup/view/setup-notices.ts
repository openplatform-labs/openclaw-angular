import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { canSetUp, foundModels } from "./setup-access";
import { SetupFailure } from "./setup-failure";
import { SetupProgress } from "./setup-progress";

/** What the last test of a model came to, and how to go on when nobody knows. */
@Component({
  selector: "app-setup-notices",
  imports: [CdsButton, InlineAlert, SetupFailure, SetupProgress, TranslatePipe],
  template: `
    @if (activation(); as activation) {
      @if (activation.phase === "testing") {
        <app-setup-progress class="model-setup__testing" data-activation-feedback>{{
          "modelSetup.testing" | t
        }}</app-setup-progress>
      } @else if (activation.phase === "failure") {
        <app-setup-failure
          data-activation-feedback
          [status]="activation.status"
          [error]="activation.error"
        />
      }
    }
    @if (verify(); as verify) {
      @if (verify.phase === "checking") {
        <app-setup-progress class="model-setup__testing">{{
          "modelSetup.testing" | t
        }}</app-setup-progress>
      } @else if (verify.phase === "failed") {
        <app-setup-failure [status]="verify.status" [error]="verify.error" />
      }
    }
    @if (view().refreshWarning; as warning) {
      <app-inline-alert tone="warning" role="alert">{{ warning }}</app-inline-alert>
    }
    @if (unresolved()) {
      <app-inline-alert class="model-setup__recovery" tone="warning" role="note">
        {{ "modelSetup.recovery.unknown" | t }}
        <span data-alert-action class="actions">
          @if (current(); as useCurrent) {
            <cds-button size="sm" (click)="useCurrent()">{{
              "modelSetup.recovery.useCurrent" | t
            }}</cds-button>
          }
          <cds-button kind="tertiary" size="sm" (click)="view().onDetect()">{{
            "modelSetup.checkAgain" | t
          }}</cds-button>
        </span>
      </app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-3);
      min-width: 0;

      &:empty {
        display: none;
      }
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupNotices {
  readonly view = input.required<ModelSetupModel>();
  /** The row of the configured model says itself how its check goes. */
  readonly withoutVerify = input(false, { transform: flag });

  protected readonly activation = computed(() =>
    canSetUp(this.view()) ? this.view().activation : null,
  );
  protected readonly verify = computed(() => (this.withoutVerify() ? null : this.view().verify));
  protected readonly unresolved = computed(() => {
    const { activation, activationUnresolved, actionsDisabled } = this.view();
    return activationUnresolved && !actionsDisabled && activation.phase !== "success";
  });
  protected readonly current = computed(() => {
    const view = this.view();
    const found = foundModels(view);
    return (found?.configuredModel || found?.setupModel) && view.canVerify
      ? view.onUseCurrentModel
      : undefined;
  });
}
