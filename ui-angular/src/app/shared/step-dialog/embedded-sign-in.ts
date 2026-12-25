import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CopyText } from "./copy-text";
import { SignInLink } from "./sign-in-link";
import { StepContext } from "./step-context";

/** A sign-in in the browser as one part of a page or a chat. */
@Component({
  selector: "app-embedded-sign-in",
  imports: [CopyText, SignInLink, TranslatePipe],
  template: `
    @let deviceCode = code();
    @let url = context.step().externalUrl;
    <p>{{ deviceCode?.message ?? ("modelSetup.wizard.browserInstructions" | t) }}</p>
    @if (deviceCode) {
      <code>{{ deviceCode.code }}</code>
    }
    <div class="actions">
      @if (url) {
        <app-sign-in-link [url]="url" [primaryFocus]="true">{{
          "modelSetup.wizard.openSignIn" | t
        }}</app-sign-in-link>
      }
      @if (deviceCode?.code ?? url; as value) {
        <app-copy-text size="md" [text]="value" [label]="copyLabel()" />
      }
    </div>
    <p role="status" aria-live="polite">{{ "modelSetup.wizard.waiting" | t }}</p>
    @if (deviceCode?.expiresInMinutes; as minutes) {
      <p>{{ "modelSetup.wizard.expires" | t: { count: "" + minutes } }}</p>
    }
    @if (deviceCode) {
      <p>{{ "modelSetup.wizard.deviceCodeWarning" | t }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      justify-items: center;
      text-align: center;
    }

    p {
      margin: 0;
      color: var(--muted);
      overflow-wrap: anywhere;
    }

    code {
      padding: 8px 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg);
      font-family: var(--mono);
      font-size: 24px;
      font-weight: 700;
      letter-spacing: 0.15em;
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmbeddedSignIn {
  protected readonly context = inject(StepContext);
  protected readonly code = computed(() => this.context.step().deviceCode);
  protected readonly copyLabel = computed(() =>
    t(this.code() ? "modelSetup.wizard.copyCode" : "modelSetup.wizard.copyLink"),
  );
}
