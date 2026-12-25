import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import view from "@carbon/icons/es/view/16.js";
import viewOff from "@carbon/icons/es/view--off/16.js";
import type { SensitiveRenderState } from "@ui/components/config-form.node.shared.ts";
import { recordCompositionEnd } from "@ui/lib/ime.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import type { SecretFieldHold } from "./secret-field-hold";

/** Keeps browsers and password managers away from a field that holds a secret of the gateway. */
@Directive({
  selector: "[appSecretInput]",
  host: {
    "[attr.autocomplete]": 'appSecretInput() ? "off" : null',
    "[attr.spellcheck]": 'appSecretInput() ? "false" : null',
    "[attr.autocapitalize]": 'appSecretInput() ? "off" : null',
    "[attr.data-1p-ignore]": 'appSecretInput() ? "" : null',
    "[attr.data-lpignore]": 'appSecretInput() ? "true" : null',
    "[attr.data-bwignore]": 'appSecretInput() ? "" : null',
    "[attr.data-form-type]": 'appSecretInput() ? "other" : null',
    "(compositionend)": "recordCompositionEnd($event)",
  },
})
export class SecretInput {
  readonly appSecretInput = input.required<boolean>();

  protected readonly recordCompositionEnd = recordCompositionEnd;
}

/**
 * The buttons of a secret field, around the field itself: the eye, and for a held secret Save and
 * Cancel. Without a stored text the eye shows or hides the value in the draft of the page.
 */
@Component({
  selector: "app-config-secret-field",
  imports: [Button, IconButton, TranslatePipe],
  template: `
    <span class="settings-secret">
      <ng-content />
      @if (eye(); as eye) {
        <button
          appIconButton
          class="settings-secret__toggle"
          [size]="28"
          [icon]="eye.revealed ? viewOff : view"
          [label]="(eye.revealed ? 'configForm.hideValue' : 'configForm.revealValue') | t"
          [pressed]="eye.revealed"
          [disabled]="!held() && disabled()"
          (click)="held() ? hold().toggleRevealed() : toggleStored.emit()"
        ></button>
      }
    </span>
    @if (hold().active() && (held() || hold().saved())) {
      <span class="cfg-secret-actions">
        <span class="cfg-secret-actions__buttons" [attr.aria-hidden]="held() ? null : 'true'">
          <button
            appButton
            type="button"
            [attr.aria-label]="('common.save' | t) + ': ' + label()"
            [busy]="hold().saving()"
            [disabled]="!held() || disabled()"
            (click)="save.emit()"
          >
            {{ "common.save" | t }}
          </button>
          <button
            appButton
            type="button"
            kind="ghost"
            [attr.aria-label]="('common.cancel' | t) + ': ' + label()"
            [disabled]="!held() || hold().saving()"
            (click)="discard.emit()"
          >
            {{ "common.cancel" | t }}
          </button>
        </span>
        @if (!held()) {
          <span class="cfg-secret-actions__saved" role="status">{{
            "configForm.secretSaved" | t
          }}</span>
        }
      </span>
    }
  `,
  styleUrls: ["./styles/field.css", "./styles/secret.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "cfg-secret",
    "[class.cfg-secret--multiline]": "multiline()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigSecretField {
  readonly hold = input.required<SecretFieldHold>();
  readonly label = input.required<string>();
  readonly state = input.required<SensitiveRenderState>();
  /** Someone else reveals the stored value. Without it there is no eye for it. */
  readonly canToggleStored = input(false, { transform: flag });
  /** The field covers what is typed. */
  readonly hidesText = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly multiline = input(false, { transform: flag });
  readonly toggleStored = output();
  readonly save = output();
  readonly discard = output();

  protected readonly view = view;
  protected readonly viewOff = viewOff;
  protected readonly held = computed(() => this.hold().text() !== undefined);
  protected readonly eye = computed(() => {
    if (this.held()) return this.hidesText() ? { revealed: this.hold().revealed() } : null;
    const { canReveal, isRevealed } = this.state();
    return canReveal && this.canToggleStored() ? { revealed: isRevealed } : null;
  });
}
