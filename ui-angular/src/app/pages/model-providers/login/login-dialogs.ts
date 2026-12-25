import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
} from "@angular/core";
import {
  ModelParamsPicker,
  type ModelPickerParams,
} from "../../../shared/model/model-params-picker";
import { WizardDialog } from "../../../shared/step-dialog/wizard-dialog";
import type { ModelProviderLogin } from "../state/login-controller";
import { LoginPicker } from "./login-picker";

/** Asks for the model that the new account is used for, once the sign-in is done. */
@Component({
  selector: "app-completion-model",
  imports: [ModelParamsPicker],
  template: ` <div #section tabindex="-1"><app-model-params-picker [params]="params()" /></div> `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    div:focus-visible {
      outline: 2px solid var(--ring);
      outline-offset: 4px;
      border-radius: var(--radius-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompletionModel {
  readonly params = input.required<ModelPickerParams>();
  /** The person asked for the choice, so it takes the focus. */
  readonly requested = input.required<boolean>();

  private readonly section = viewChild.required<ElementRef<HTMLElement>>("section");

  constructor() {
    afterNextRender(() => {
      if (this.requested()) this.section().nativeElement.focus({ preventScroll: true });
    });
  }
}

/** Signing in to a provider: first the choice of an account, then the steps of the gateway. */
@Component({
  selector: "app-login-dialogs",
  imports: [CompletionModel, LoginPicker, WizardDialog],
  template: `
    @if (picker(); as picker) {
      <app-login-picker [login]="login()" [picker]="picker" [opener]="opener()" />
    } @else {
      <app-wizard-dialog [wizard]="wizard()" [returnFocusFallback]="opener()">
        @if (completion(); as params) {
          <app-completion-model
            [params]="params"
            [requested]="login().completionPickerRequested()"
          />
        }
      </app-wizard-dialog>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginDialogs {
  readonly login = input.required<ModelProviderLogin>();
  /** Gets the focus back at the end. */
  readonly opener = input<HTMLElement | null>(null);

  protected readonly picker = computed(() => this.login().picker(), { equal: () => false });
  protected readonly wizard = computed(
    () => {
      const login = this.login();
      return {
        ...login.wizardViewProps,
        busy: login.saving(),
        doneAction: login.doneAction(),
      };
    },
    { equal: () => false },
  );
  protected readonly completion = computed(() => this.login().completionModelPicker(), {
    equal: () => false,
  });
}
