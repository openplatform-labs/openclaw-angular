import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  signal,
  viewChild,
} from "@angular/core";
import view from "@carbon/icons/es/view/16.js";
import viewOff from "@carbon/icons/es/view--off/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * A secret that can be revealed. While hidden it is a real password field, so the value is never
 * spoken or offered to translation tools, and a row of asterisks shows how much was typed.
 */
@Component({
  selector: "app-sensitive-input",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (!revealed()) {
      <span class="mask" [class.off]="disabled()" aria-hidden="true">
        <span [style.transform]="'translateX(' + -scrolled() + 'px)'">{{ mask() }}</span>
      </span>
    }
    <input
      #field
      autocomplete="off"
      name="wizard-text"
      spellcheck="false"
      [id]="inputId()"
      [type]="revealed() ? 'text' : 'password'"
      [value]="value()"
      [disabled]="disabled()"
      [readOnly]="readOnly()"
      [placeholder]="placeholder()"
      [attr.aria-label]="label()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-invalid]="invalid() ? 'true' : null"
      (input)="edit(field)"
      (change)="scrolled.set(field.scrollLeft)"
      (focus)="scrolled.set(field.scrollLeft)"
      (scroll)="scrolled.set(field.scrollLeft)"
    />
    <button
      type="button"
      [disabled]="disabled()"
      [attr.aria-controls]="inputId()"
      [attr.aria-label]="(revealed() ? 'configForm.hideValue' : 'configForm.revealValue') | t"
      [attr.aria-pressed]="revealed()"
      (click)="revealed.set(!revealed())"
    >
      <svg [appIcon]="revealed() ? viewOff : view"></svg>
    </button>
  `,
  host: {
    "[attr.data-size]": "size()",
    "[class.concealed]": "!revealed()",
    "[class.disabled]": "disabled()",
    "[class.invalid]": "invalid()",
  },
  styles: `
    :host {
      --sensitive-size: 44px;
      --sensitive-inset: 12px;

      position: relative;
      display: flex;
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      min-height: var(--sensitive-size);
      border: 1px solid transparent;
      border-radius: var(--field-radius);
      background:
        linear-gradient(var(--cds-field), var(--cds-field)) padding-box,
        linear-gradient(
            to bottom,
            var(--cds-border-subtle) calc(100% - 4px),
            var(--cds-border-strong) 100%
          )
          border-box;
    }

    :host([data-size="md"]) {
      --sensitive-size: 40px;
      --sensitive-inset: calc(var(--field-padding-inline) - 1px);
    }

    :host([data-size="sm"]) {
      --sensitive-size: 32px;
      --sensitive-inset: calc(var(--field-padding-inline) - 1px);

      @media (pointer: coarse), (max-width: 640px) {
        --sensitive-size: 40px;
      }
    }

    :host(.disabled) {
      background: var(--cds-field);
    }

    :host(.invalid) {
      outline: 2px solid var(--cds-support-error);
      outline-offset: -2px;
    }

    :host:has(input:focus-visible) {
      outline: 2px solid var(--ring);
      outline-offset: -2px;
    }

    input {
      flex: 1 1 auto;
      width: 100%;
      min-width: 0;
      padding: 0 var(--sensitive-inset);
      border: 0;
      outline: none;
      background: transparent;
      color: var(--cds-text-primary);

      &::placeholder {
        color: var(--cds-text-placeholder);
        opacity: 1;
      }

      &:disabled {
        color: var(--cds-text-disabled);
        cursor: not-allowed;

        &::placeholder {
          color: var(--cds-text-disabled);
        }
      }
    }

    .mask {
      position: absolute;
      inset-block: 0;
      inset-inline: 0 var(--sensitive-size);
      display: flex;
      align-items: center;
      margin-inline: var(--sensitive-inset);
      overflow: hidden;
      color: var(--cds-text-primary);
      font-family: var(--mono);
      line-height: 1;
      letter-spacing: 0.08em;
      white-space: nowrap;
      pointer-events: none;
    }

    .off {
      color: var(--cds-text-disabled);
    }

    :host(.concealed) input {
      caret-color: var(--cds-text-primary);

      &,
      &::selection {
        color: transparent;
      }

      &::placeholder {
        color: var(--cds-text-placeholder);
      }

      &:disabled::placeholder {
        color: var(--cds-text-disabled);
      }
    }

    button {
      display: grid;
      flex: none;
      place-items: center;
      width: var(--sensitive-size);
      padding: 0;
      border: 0;
      border-radius: var(--field-radius);
      background: transparent;
      color: var(--cds-icon-primary);

      &:hover:where(:not(:disabled)) {
        background: var(--cds-background-hover);
      }

      &:active:where(:not(:disabled)) {
        background: var(--cds-background-active);
      }

      &:focus-visible {
        outline-offset: -3px;
      }

      &:disabled {
        color: var(--cds-icon-disabled);
        cursor: not-allowed;
      }
    }

    /* The system colours cannot be made transparent, so the browser's own dots stay visible. */
    @media (forced-colors: active) {
      :host {
        border-color: ButtonBorder;
      }

      .mask {
        display: none;
      }

      :host(.concealed) input {
        color: CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SensitiveInput {
  readonly inputId = input.required<string>();
  readonly value = model.required<string>();
  readonly revealed = model(false);
  /** The name, when no `<label for>` points to the field. */
  readonly label = input<string>();
  readonly placeholder = input("");
  readonly disabled = input(false, { transform: flag });
  /** Keeps the focus and the look, and can still be revealed. */
  readonly readOnly = input(false, { transform: flag });
  readonly invalid = input(false, { transform: flag });
  readonly describedBy = input<string>();
  /** As the sizes of a Carbon field: 32px (40px for a finger), 40px, and 44px for the login. */
  readonly size = input<"sm" | "md" | "lg">("lg");

  protected readonly view = view;
  protected readonly viewOff = viewOff;
  protected readonly scrolled = signal(0);
  protected readonly mask = computed(() => "*".repeat([...graphemes.segment(this.value())].length));
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");

  focus(options?: FocusOptions): void {
    this.field().nativeElement.focus(options);
  }

  protected edit(field: HTMLInputElement): void {
    this.scrolled.set(field.scrollLeft);
    this.value.set(field.value);
  }
}
