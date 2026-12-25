import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { LoginFailureFeedback } from "@ui/components/login-gate-feedback.ts";
import { classifyGatewaySecret } from "@ui/lib/gateway-secret-shape.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../../shared/carbon/carbon-element";
import { CdsButton } from "../../shared/carbon/elements/button";
import { SensitiveInput } from "../../shared/ui/sensitive-input";
import type { LoginConnection } from "../root/login-connection";

/** Address and secret of the gateway. Enter in a field connects. */
@Component({
  selector: "app-login-form",
  imports: [CdsButton, SensitiveInput, TranslatePipe],
  template: `
    @let state = connection().state();
    <div class="login-gate__form">
      <div class="field">
        <label for="login-gate-url">{{ "login.gatewayUrl" | t }}</label>
        <input
          #url
          id="login-gate-url"
          inputmode="url"
          autocapitalize="none"
          autocorrect="off"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="go"
          placeholder="wss://gateway.example:443"
          [attr.aria-invalid]="invalidField() === 'url' ? 'true' : null"
          [value]="state.gatewayUrl"
          (input)="connection().setGatewayUrl(url.value)"
          (compositionend)="recordCompositionEnd($event)"
          (keyup)="clearCompositionEnd($event)"
          (focusout)="clearCompositionEnd($event)"
          (keydown)="connectOnEnter($event)"
        />
      </div>
      <div class="field">
        <label for="login-gate-credential">{{ "login.secret" | t }}</label>
        <app-sensitive-input
          inputId="login-gate-credential"
          [placeholder]="'login.secretPlaceholder' | t"
          [invalid]="invalidField() === 'credential'"
          [describedBy]="isSetupCode() ? 'login-gate-secret-hint' : undefined"
          [value]="state.secret"
          (valueChange)="connection().setSecret($event)"
          [revealed]="state.secretShown"
          (revealedChange)="connection().toggleSecret()"
          (compositionend)="recordCompositionEnd($event)"
          (keyup)="clearCompositionEnd($event)"
          (focusout)="clearCompositionEnd($event)"
          (keydown)="connectOnEnter($event)"
        />
        @if (isSetupCode()) {
          <p id="login-gate-secret-hint" role="status">{{ "login.setupCodeHint" | t }}</p>
        }
      </div>
      @if (submit()) {
        <cds-button class="login-gate__connect" (click)="connection().connect()">{{
          "common.connect" | t
        }}</cds-button>
      }
    </div>
  `,
  styleUrl: "./login-form.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginForm {
  readonly connection = input.required<LoginConnection>();
  readonly feedback = input<LoginFailureFeedback | null>(null);
  /** Without it the page around the form has the button. */
  readonly submit = input(false, { transform: flag });

  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly isSetupCode = computed(
    () => classifyGatewaySecret(this.connection().state().secret) === "setup-code",
  );
  protected readonly invalidField = computed(() => {
    const feedback = this.feedback();
    return feedback?.placement === "form" ? feedback.field : undefined;
  });

  protected connectOnEnter(event: KeyboardEvent): void {
    // The button that shows the secret sends its keys here too.
    if (!(event.target instanceof HTMLInputElement) || isComposingKeyboardEvent(event)) {
      return;
    }
    if (event.key === "Enter") {
      this.connection().connect();
    }
  }
}
