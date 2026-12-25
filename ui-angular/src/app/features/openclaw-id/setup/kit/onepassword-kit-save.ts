import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import type { RecoveryKitDetails } from "@ui/lib/openclaw-id/kit-export.ts";
import { mountOnePasswordKit } from "@ui/lib/openclaw-id/onepassword-save.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";

/**
 * The package centres its note above the button, where the scrolling dialog body cuts it off, and
 * marks the focus only with shadows and backgrounds, which forced colours remove. Its icons keep their colours there.
 */
const SHADOW_STYLES = `
  .wrapper #onepassword-modal {
    top: 40px;
    bottom: auto;
    left: 0;
  }

  @media (forced-colors: active) {
    #onepassword-icon path,
    #close-icon path {
      fill: ButtonText;
    }

    .onepasswordSaveBtn:focus-visible,
    .iconButton:focus-visible,
    #onepassword-modal:focus-visible,
    #onepassword-modal a:focus-visible {
      outline: 2px solid Highlight;
      outline-offset: 2px;
    }
  }
`;

/**
 * The button of 1Password that saves a recovery kit as a login. The package draws it, disabled; the
 * browser extension enables it. Without the extension nothing is visible. Saving does not count as
 * the confirmation that the kit is safe.
 */
@Component({
  selector: "app-onepassword-kit-save",
  imports: [TranslatePipe],
  template: `
    <div #button></div>
    <p>{{ "openclawId.kitOtherPasswordManagers" | t }}</p>
  `,
  // The note of ui/src/styles/secret-reveal.css.
  styles: `
    :host {
      display: block;
    }

    :host([hidden]) {
      display: none;
    }

    p {
      margin: 0;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.5;
    }
  `,
  host: { "[hidden]": "!enabled()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnePasswordKitSave {
  readonly details = input.required<RecoveryKitDetails>();
  readonly accountEmail = input<string | null>();
  protected readonly enabled = signal(false);
  private readonly button = viewChild.required<ElementRef<HTMLElement>>("button");

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { hostname, kit } = this.details();
      const account = t("openclawId.kitAccountFallback", { name: clawNameFromHostname(hostname) });
      const url = `https://${hostname}`;
      const host = this.button().nativeElement;
      const dispose = mountOnePasswordKit(
        host,
        {
          title: account,
          username: this.accountEmail() || account,
          code: kit.text,
          url,
          notes: t("openclawId.kitOnePasswordNotes", { url, id: kit.rootFingerprint }),
        },
        (enabled) => this.enabled.set(enabled),
      );
      destroyRef.onDestroy(dispose);
      const style = document.createElement("style");
      style.textContent = SHADOW_STYLES;
      host.querySelector("onepassword-save-button")?.shadowRoot?.append(style);
    });
  }
}
