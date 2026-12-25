import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SensitiveInput } from "../../../shared/ui/sensitive-input";
import type { ProviderRow } from "../state/provider-row";

/** The field for a new API key inside the row of a provider. Its owner keeps the draft. */
@Component({
  selector: "app-provider-key-form",
  imports: [CdsButton, SensitiveInput, SettingsSelect, TranslatePipe],
  template: `
    @let editor = row().keyEditor;
    @if (editor.replacement.options(); as options) {
      <app-settings-select
        [label]="'modelProviders.apiKey.replaceNamed' | t"
        [disabled]="editor.disabled()"
        [options]="options"
        [value]="editor.replacement.value()"
        (valueChange)="editor.replacement.choose($event)"
      />
    }
    @if (editor.replacement.label(); as label) {
      <strong>{{ label }}</strong>
    }
    <app-sensitive-input
      size="sm"
      [inputId]="inputId()"
      [label]="'modelProviders.apiKey.label' | t"
      [placeholder]="
        (editor.replaces()
          ? 'modelProviders.apiKey.replacePlaceholder'
          : 'modelProviders.apiKey.placeholder'
        ) | t
      "
      [disabled]="editor.disabled()"
      [value]="draft()"
      (valueChange)="draftChange.emit($event)"
    />
    <div class="actions">
      <cds-button size="sm" kind="tertiary" [disabled]="editor.busy()" (click)="cancel()">{{
        "common.cancel" | t
      }}</cds-button>
      <cds-button size="sm" [disabled]="!editor.canSave()" (click)="editor.save()">{{
        editor.saveLabel()
      }}</cds-button>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: flex-end;
    }

    strong {
      font-size: var(--control-ui-text-sm);
      font-weight: 500;
      overflow-wrap: anywhere;
    }

    app-sensitive-input {
      flex: 1 1 16rem;
      width: auto;
    }

    .actions {
      display: flex;
      flex: none;
      gap: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderKeyForm {
  readonly row = input.required<ProviderRow>();
  readonly inputId = input.required<string>();
  readonly draft = input.required<string>();
  readonly draftChange = output<string>();
  readonly cancelled = output();

  private readonly field = viewChild.required(SensitiveInput);

  constructor() {
    afterNextRender(() => this.field().focus());
  }

  protected cancel(): void {
    const { keyEditor } = this.row();
    if (!keyEditor.busy()) {
      keyEditor.close();
      this.cancelled.emit();
    }
  }
}
