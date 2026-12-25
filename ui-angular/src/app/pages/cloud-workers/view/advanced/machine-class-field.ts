import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { SelectPicker } from "../../../../shared/select/select-picker";
import { mediaQuery } from "../../../../shared/settings-kit/media-query";
import { CloudWorkerProfilesState } from "../../state/cloud-worker-profiles-state.service";
import { focusWhenDrawn } from "../focus";

type TextInput = HTMLElementTagNameMap["cds-text-input"];

/** The advertised device classes as a list, and a field for one that is not among them. */
@Component({
  selector: "app-cloud-machine-class-field",
  imports: [CdsTextInput, SelectPicker, TranslatePipe],
  template: `
    @if (choice.showPicker()) {
      <openclaw-select-picker
        triggerId="cloud-worker-machine-class"
        [label]="'cloudWorkersPage.fields.machineClass' | t"
        [options]="choice.options()"
        [value]="choice.selected()"
        [disabled]="state.saving()"
        (valueChange)="choice.select($event)"
      />
    }
    @if (choice.showInput()) {
      <cds-text-input
        #free
        hideLabel
        autocomplete="off"
        [size]="touch() ? 'md' : 'sm'"
        [attr.spellcheck]="false"
        [label]="'cloudWorkersPage.fields.machineClass' | t"
        [value]="state.draft().machineClass"
        [disabled]="state.saving()"
        (valueChange)="choice.input($event)"
      />
    }
  `,
  styles: `
    :host {
      display: grid;
      flex: 0 1 220px;
      width: 220px;
      gap: var(--space-2);
      min-width: 0;
    }

    cds-text-input {
      min-width: 0;
      font-family: var(--mono);
    }

    @media (max-width: 640px) {
      :host {
        flex: 1 1 0;
        width: auto;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MachineClassField {
  protected readonly state = inject(CloudWorkerProfilesState);
  protected readonly choice = this.state.machineClassChoice;
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  private readonly free = viewChild<string, ElementRef<TextInput>>("free", { read: ElementRef });

  constructor() {
    let answered = untracked(this.choice.focusRequests);
    afterRenderEffect(() => {
      const field = this.free()?.nativeElement;
      const requests = this.choice.focusRequests();
      if (field && requests !== answered) {
        answered = requests;
        untracked(() => void focusAndSelect(field));
      }
    });
  }
}

async function focusAndSelect(field: TextInput): Promise<void> {
  await focusWhenDrawn(field);
  field.shadowRoot?.querySelector("input")?.select();
}
