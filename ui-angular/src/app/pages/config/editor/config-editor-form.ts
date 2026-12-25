import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import {
  ConfigForm,
  ConfigFormActions,
  ConfigFormPrelude,
} from "../../../shared/config-form/config-form";
import type {
  ConfigFormData,
  CuratedConfigSection,
} from "../../../shared/config-form/config-section";
import { Button } from "../../../shared/ui/button";
import type { ConfigEditor } from "./config-editor";

/**
 * The generated form of the editor alone, for a section that puts it into a place of its own:
 *
 *     <app-settings-disclosure …><app-config-editor-form [editor]="page.editor" /></app-settings-disclosure>
 */
@Component({
  selector: "app-config-editor-form",
  imports: [Button, ConfigForm, ConfigFormActions, ConfigFormPrelude, NgTemplateOutlet],
  template: `
    <app-config-form
      [form]="form()"
      [onPatch]="editor().patch"
      [onRemove]="editor().remove"
      [onOpenRaw]="editor().openRaw() ?? undefined"
      [onToggleSensitivePath]="editor().toggleSensitivePath"
      (showAdvancedChange)="editor().setAdvancedShown($event)"
    >
      @if (editor().envReveal(); as reveal) {
        <ng-template appConfigFormActions>
          <button
            appButton
            type="button"
            kind="tertiary"
            [icon]="reveal.revealed ? icons.eyeOff : icons.eye"
            [attr.aria-pressed]="reveal.revealed"
            [attr.title]="reveal.title"
            (click)="editor().toggleEnvReveal()"
          >
            {{ reveal.label }}
          </button>
        </ng-template>
      }
      @if (prelude(); as rows) {
        <ng-template appConfigFormPrelude><ng-container [ngTemplateOutlet]="rows" /></ng-template>
      }
    </app-config-form>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigEditorForm {
  readonly editor = input.required<ConfigEditor>();
  /** Rows above the common settings. */
  readonly prelude = input<TemplateRef<unknown>>();
  readonly curatedSections = input<Readonly<Record<string, CuratedConfigSection>>>();

  protected readonly icons = iconData;
  protected readonly form = computed((): ConfigFormData => ({
    ...this.editor().form(),
    curatedSections: this.curatedSections(),
    maskSensitive: true,
    isSensitivePathRevealed: this.editor().isSensitivePathRevealed,
  }));
}
