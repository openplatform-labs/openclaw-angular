import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../../shared/ui/button";
import type { BrowserSignIn } from "./view-model";

/** The agent waits for the person to sign in to a page. */
@Component({
  selector: "app-browser-sign-in-bar",
  imports: [Button, TranslatePipe],
  template: `
    @let state = signIn();
    <div>
      <strong>{{ state.title }}</strong>
      @if (state.hint) {
        <span>{{ state.hint }}</span>
      }
    </div>
    <button
      appButton
      type="button"
      kind="tertiary"
      [disabled]="state.sending"
      (click)="cancelled.emit()"
    >
      {{ "common.cancel" | t }}
    </button>
    @if (state.handBack; as handBack) {
      <button appButton type="button" [disabled]="handBack.disabled" (click)="handedBack.emit()">
        {{ "browser.handBack" | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding: 8px 12px;
      border-bottom: 1px solid var(--border);
    }

    div {
      display: grid;
      flex: 1 1 190px;
      gap: 4px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  host: {
    class: "bp-sign-in",
    role: "dialog",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserSignInBar {
  readonly signIn = input.required<BrowserSignIn>();
  readonly cancelled = output();
  readonly handedBack = output();
  protected readonly label = computed(() => t("browser.signIn"));
}
