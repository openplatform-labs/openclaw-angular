import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CopyText } from "./copy-text";
import { SignInBadge } from "./sign-in-badge";
import { SignInLink } from "./sign-in-link";
import { StepContext } from "./step-context";

/** Explains a sign-in whose last page cannot reach the gateway, so that its address is pasted. */
@Component({
  selector: "app-paste-sign-in",
  imports: [CopyText, SignInBadge, SignInLink, TranslatePipe],
  template: `
    <div class="row">
      <app-sign-in-badge
        [icon]="context.signInIcon()"
        [brandId]="context.brandId()"
        [providerLabel]="context.providerLabel()"
        [waiting]="true"
        [compact]="true"
      />
      @if (context.presentation() === "model-setup") {
        <h2>{{ context.providerLabel() || ("modelSetup.wizard.signInTitle" | t) }}</h2>
      }
    </div>
    <p>{{ "modelSetup.wizard.pasteDescription" | t }}</p>
    <span class="sr-only" role="status" aria-live="polite">{{
      context.providerLabel()
        ? ("modelSetup.wizard.waitingForProvider" | t: { provider: context.providerLabel()! })
        : ("modelSetup.wizard.waiting" | t)
    }}</span>
    <div class="row">
      <app-sign-in-link kind="tertiary" size="sm" [external]="true" [url]="context.pasteUrl()">{{
        "modelSetup.wizard.openSignInPage" | t
      }}</app-sign-in-link>
      <app-copy-text
        kind="ghost"
        [text]="context.pasteUrl() ?? ''"
        [label]="'modelSetup.wizard.copyLink' | t"
      />
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      justify-items: start;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }

    h2,
    p {
      margin: 0;
    }

    h2 {
      font-size: 18px;
      line-height: 1.3;
    }

    p {
      color: var(--muted);
      line-height: 1.5;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasteSignIn {
  protected readonly context = inject(StepContext);
}
