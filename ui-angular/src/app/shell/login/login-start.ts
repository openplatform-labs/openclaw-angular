import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import type { LoginFailureFeedback } from "@ui/components/login-gate-feedback.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { CdsButton } from "../../shared/carbon/elements/button";
import { CdsLink } from "../../shared/carbon/elements/link";
import type { LoginConnection } from "../root/login-connection";
import { ConnectCommand } from "./connect-command";
import { FailureFooter, FailureSteps } from "./failure-steps";
import { LoginForm } from "./login-form";

/** The login page while address and secret come first: at the start, or when one of them is wrong. */
@Component({
  selector: "app-login-start",
  imports: [
    CdsButton,
    CdsLink,
    ConnectCommand,
    FailureFooter,
    FailureSteps,
    IconDirective,
    LoginForm,
    TranslatePipe,
  ],
  template: `
    @let failure = feedback();
    <section
      class="login-gate__body"
      [class.login-gate__failure]="failure"
      [attr.role]="failure ? 'status' : null"
      [attr.aria-live]="failure ? 'polite' : null"
      [attr.data-kind]="failure?.kind"
      [attr.data-tone]="failure?.tone"
    >
      <div class="login-gate__status-text">
        <h1 [class]="failure ? 'login-gate__failure-title' : 'login-gate__heading'">
          {{ failure?.title ?? ("login.heading" | t) }}
        </h1>
        <p [class]="failure ? 'login-gate__failure-summary' : 'login-gate__lede'">
          {{ failure?.summary ?? ("login.lede" | t) }}
        </p>
      </div>
      <app-login-form submit [connection]="connection()" [feedback]="failure" />
      @if (canPair()) {
        <cds-button class="login-gate__browser-pair-start" kind="ghost" (click)="pair.emit()"
          ><span>{{ "login.browserPair.open" | t }}</span
          ><svg slot="icon" [appIcon]="chevronRight"></svg
        ></cds-button>
      }
      @if (failure) {
        <app-failure-steps [feedback]="failure" />
        <app-failure-footer [feedback]="failure" />
      } @else {
        <details class="login-gate__help">
          <summary>{{ "connection.help.title" | t }}</summary>
          <ol class="login-gate__steps">
            <li>
              {{ "connection.help.step1" | t }}
              <app-connect-command command="openclaw gateway run" />
            </li>
            <li>
              {{ "connection.help.step2" | t }}
              <app-connect-command command="openclaw dashboard" />
            </li>
            <li>{{ "connection.help.step3" | t }}</li>
          </ol>
          <cds-link
            size="sm"
            href="https://docs.openclaw.ai/web/dashboard"
            [target]="target"
            [rel]="rel"
            >{{ "connection.help.docsLink" | t }}</cds-link
          >
        </details>
      }
    </section>
  `,
  styleUrl: "./login-body.css",
  styles: `
    .login-gate__help {
      padding-block-start: 16px;
      border-block-start: 1px solid var(--border);
    }

    summary {
      width: fit-content;
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
    }

    .login-gate__steps {
      margin: 10px 0;
      padding-inline-start: 20px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.6;
    }

    li + li {
      margin-block-start: 6px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginStart {
  readonly connection = input.required<LoginConnection>();
  readonly feedback = input<LoginFailureFeedback | null>(null);
  readonly canPair = input(false);
  /** The person wants to pair this browser with a code. */
  readonly pair = output();

  protected readonly chevronRight = chevronRight;
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
}
