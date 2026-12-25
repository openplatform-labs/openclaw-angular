import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ModelProviderLogin } from "../state/login-controller";

/** The account that the default model uses is gone. */
@Component({
  selector: "app-account-recovery",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    @if (recovery(); as recovery) {
      <app-inline-alert tone="warning" role="status" data-models-account-recovery>
        {{ "modelProviders.login.missingSelection" | t: { model: recovery.model } }}
        <button
          data-alert-action
          data-models-recover-account
          appButton
          kind="tertiary"
          type="button"
          [disabled]="recovery.disabled"
          (click)="recovery.onChoose()"
        >
          {{ "modelProviders.login.chooseAccount" | t }}
        </button>
      </app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountRecovery {
  readonly login = input.required<ModelProviderLogin>();

  protected readonly recovery = computed(() => this.login().recoveryView(), {
    equal: () => false,
  });
}
