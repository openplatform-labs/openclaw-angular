import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { CredentialReferenceDialog, PluginCredentialEditor } from "../state/credential-editor";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Where a key of a plugin comes from: the source, its provider and the name that it has there. */
@Component({
  selector: "app-plugin-credential-reference-dialog",
  imports: [
    Button,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    SelectPicker,
    SettingsSelect,
    TranslatePipe,
  ],
  templateUrl: "./reference-dialog.html",
  styleUrls: ["../../../shared/config-form/styles/field.css", "./styles/reference-dialog.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCredentialReferenceDialog {
  readonly dialog = input.required<CredentialReferenceDialog>();
  readonly editor = input.required<PluginCredentialEditor>();
  readonly label = input.required<string>();
  readonly returnFocus = input<HTMLElement | null>(null);

  private readonly customName = viewChild<ElementRef<HTMLInputElement>>("customName");
  /** No provider has this name, so it can stand for the entry that asks for one. */
  private readonly customValue = computed(() => {
    const names = new Set(this.dialog().providers.map(({ value }) => value));
    let value = "__custom_provider__";
    while (names.has(value)) {
      value += "_";
    }
    return value;
  });
  protected readonly providers = computed(() =>
    this.dialog().providers.map((option) => ({
      ...option,
      value: option.value ?? this.customValue(),
    })),
  );
  protected readonly provider = computed(() => {
    const { customProvider, reference } = this.dialog();
    return customProvider ? this.customValue() : reference.provider;
  });
  private nameWanted = false;

  constructor() {
    // The field exists only after the choice was rendered.
    effect(() => {
      const field = this.customName()?.nativeElement;
      untracked(() => {
        if (field && this.nameWanted) {
          this.nameWanted = false;
          // The list returns the focus to its button when it closes.
          setTimeout(() => {
            field.focus();
            field.select();
          });
        }
      });
    });
  }

  protected chooseProvider(value: string): void {
    const custom = value === this.customValue();
    this.nameWanted = custom;
    this.editor().chooseProvider(custom ? null : value);
  }

  protected cancel(event?: Event): void {
    event?.preventDefault();
    void this.editor().dismissReference();
  }

  protected save(): void {
    void this.editor().saveReference();
  }
}
