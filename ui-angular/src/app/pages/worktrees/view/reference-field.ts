import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { SelectPicker } from "../../../shared/select/select-picker";
import type { ReferenceChoice } from "../state/reference-choice";

type TextInput = HTMLElementTagNameMap["cds-text-input"];

/** The known repositories or branches as a list, and a field for one that is not among them. */
@Component({
  selector: "app-worktree-reference-field",
  imports: [CdsTextInput, SelectPicker],
  template: `
    <openclaw-select-picker
      searchable="always"
      showSelectedDescription
      [triggerId]="fieldId()"
      [label]="label()"
      [options]="choice().options()"
      [value]="choice().selected()"
      [disabled]="disabled()"
      [loading]="loading()"
      (valueChange)="choice().select($event)"
    />
    @if (choice().custom()) {
      <cds-text-input
        #free
        hideLabel
        size="sm"
        autocomplete="off"
        [label]="customLabel()"
        [value]="value()"
        [disabled]="disabled()"
        (valueChange)="choice().input($event)"
        (change)="choice().commit()"
      />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      width: 100%;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReferenceField {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly customLabel = input.required<string>();
  readonly value = input.required<string>();
  readonly choice = input.required<ReferenceChoice>();
  readonly disabled = input(false);
  /** The list may still grow. */
  readonly loading = input(false);

  private readonly free = viewChild<string, ElementRef<TextInput>>("free", { read: ElementRef });

  constructor() {
    let answered = 0;
    afterRenderEffect(() => {
      const field = this.free()?.nativeElement;
      const requests = this.choice().focusRequests();
      if (field && requests !== answered) {
        answered = requests;
        untracked(() => void focusAndSelect(field));
      }
    });
  }
}

async function focusAndSelect(field: TextInput): Promise<void> {
  // A new element has no field to focus until Carbon has drawn it.
  await field.updateComplete;
  const input = field.shadowRoot?.querySelector("input");
  input?.focus();
  input?.select();
}
