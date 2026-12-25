import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  signal,
  type TemplateRef,
} from "@angular/core";
import type { WizardLoginState } from "../../pages/model-providers/state/wizard-login";
import { flag } from "../carbon/carbon-element";
import { WizardDialog } from "./wizard-dialog";

export type { WizardLoginState };
export type WizardLoginOptions = NonNullable<Parameters<WizardLoginState["viewProps"]>[0]>;

/** The wizard dialog of a `createWizardLogin()`: `<app-wizard-login [login]="login" />`. */
@Component({
  selector: "app-wizard-login",
  imports: [WizardDialog],
  template: `
    <app-wizard-dialog
      [wizard]="view()"
      [browserSignIn]="browserSignIn()"
      [signInIcon]="signInIcon()"
      [returnFocusFallback]="opener()"
      ><ng-content
    /></app-wizard-dialog>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WizardLogin {
  readonly login = input.required<WizardLoginState>();
  readonly options = input<WizardLoginOptions>();
  readonly browserSignIn = input(false, { transform: flag });
  readonly signInIcon = input<TemplateRef<unknown>>();

  protected readonly view = computed(() => this.login().viewProps(this.options()));
  /** The button is often turned off during the sign-in, and has lost the focus before it opens. */
  protected readonly opener = signal<HTMLElement | null>(null);
  private readonly signingIn = computed(() => this.login().state().phase !== "idle");

  constructor() {
    const document = inject(DOCUMENT);
    afterRenderEffect({
      earlyRead: () => {
        if (!this.signingIn()) return;
        const { activeElement, body } = document;
        this.opener.set(
          activeElement instanceof HTMLElement && activeElement !== body ? activeElement : null,
        );
      },
    });
  }
}
