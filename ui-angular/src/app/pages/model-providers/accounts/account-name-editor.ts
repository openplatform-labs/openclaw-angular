import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";

/** Takes the place of the name of an account. Its owner keeps the draft. */
@Component({
  selector: "app-account-name-editor",
  imports: [Button, TranslatePipe],
  template: `
    <form (submit)="save($event)" (keydown.escape)="escape($event)">
      <input
        #name
        maxlength="80"
        autocomplete="off"
        [attr.aria-label]="'modelProviders.profiles.accountName' | t"
        [placeholder]="'modelProviders.profiles.accountNamePlaceholder' | t"
        [readOnly]="saving()"
        [value]="draft()"
        (input)="draftChange.emit(name.value)"
      />
      <button appButton kind="ghost" type="button" [disabled]="saving()" (click)="cancelled.emit()">
        {{ "common.cancel" | t }}
      </button>
      <button appButton type="submit" [disabled]="saving()">{{ "common.save" | t }}</button>
    </form>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    form {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: flex-end;
    }

    input {
      flex: 1 1 12rem;
      box-sizing: border-box;
      min-width: 0;
      height: 32px;
      padding-inline: var(--space-3);
      border: 1px solid var(--cds-border-strong);
      border-radius: var(--field-radius);
      background: var(--cds-field);
      color: var(--cds-text-primary);
      font-size: var(--control-ui-text-md);

      &::placeholder {
        color: var(--cds-text-placeholder);
        opacity: 1;
      }

      &:focus {
        outline: 2px solid var(--cds-focus);
        outline-offset: -2px;
      }
    }

    @media (pointer: coarse) {
      input {
        height: 40px;
        font-size: var(--control-ui-input-text-size);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountNameEditor {
  readonly draft = input.required<string>();
  readonly saving = input.required<boolean>();
  readonly draftChange = output<string>();
  readonly saved = output();
  readonly cancelled = output();

  private readonly name = viewChild.required<ElementRef<HTMLInputElement>>("name");

  constructor() {
    afterNextRender(() => {
      const { nativeElement } = this.name();
      nativeElement.focus();
      nativeElement.select();
    });
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (!this.saving()) {
      this.saved.emit();
    }
  }

  protected escape(event: Event): void {
    if (!this.saving()) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelled.emit();
    }
  }
}
