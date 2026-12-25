import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  type TemplateRef,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { SettingIdentifier } from "../settings-kit/row-inputs";
import { SettingsRow } from "../settings-kit/settings-row";
import { ModelParamsPicker, type ModelPickerParams } from "./model-params-picker";

/** The first fallback of a model, how many follow it, and an editor for all of them. */
@Component({
  selector: "app-fallback-model-row",
  imports: [ModelParamsPicker, NgTemplateOutlet, SettingsRow, TranslatePipe],
  template: `
    <app-settings-row stacked="narrow" [setting]="setting()" [label]="params().label">
      <span data-row-description>
        {{ params().description }}
        @if (editor()) {
          <button type="button" [attr.aria-expanded]="editing()" (click)="editing.set(!editing())">
            {{ "agents.overview.editFallbackChain" | t }}
          </button>
        }
      </span>
      <div class="chain">
        <app-model-params-picker [params]="params()" />
        @if (editing() && editor(); as editor) {
          <ng-container [ngTemplateOutlet]="editor" />
        }
      </div>
    </app-settings-row>
  `,
  styles: `
    :host {
      display: block;
    }

    button {
      display: block;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--cds-link-primary);
      font: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .chain {
      display: grid;
      gap: var(--space-2);
      width: 100%;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FallbackModelRow {
  readonly setting = input.required<SettingIdentifier>();
  readonly params = input.required<ModelPickerParams & { readonly description?: string }>();
  readonly editor = input<TemplateRef<unknown>>();

  protected readonly editing = linkedSignal({
    source: () => this.editor() !== undefined,
    computation: () => false,
  });
}
