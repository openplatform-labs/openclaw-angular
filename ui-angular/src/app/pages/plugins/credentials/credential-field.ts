import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import launch from "@carbon/icons/es/launch/16.js";
import view from "@carbon/icons/es/view/16.js";
import viewOff from "@carbon/icons/es/view--off/16.js";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { clearCompositionEnd, isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { CdsLink } from "../../../shared/carbon/elements/link";
import { SecretInput } from "../../../shared/config-form/secret-field";
import { RetryAction } from "../../../shared/settings-kit/links";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { createPluginCredentialEditor } from "../state/credential-editor";
import type { PluginCredentialEditorProps } from "../state/settings-types";
import { PluginCredentialReferenceDialog } from "./reference-dialog";

registerEnglishCatalog(registerPluginManagementEnglish);

let instances = 0;

/**
 * A key of a plugin: typed here, taken from a secret reference, or set by the environment. A typed
 * key is saved with Enter or when the focus leaves the field. A stored one stays covered until the
 * eye asks the gateway for it.
 */
@Component({
  selector: "openclaw-plugin-credential-editor",
  imports: [
    Button,
    CdsLink,
    IconButton,
    IconDirective,
    PluginCredentialReferenceDialog,
    RetryAction,
    SecretInput,
    TranslatePipe,
  ],
  templateUrl: "./credential-field.html",
  styleUrls: [
    "../../../shared/config-form/styles/field.css",
    "../../../shared/config-form/styles/secret.css",
    "./styles/credential-field.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCredentialField {
  readonly credential = input.required<PluginCredentialEditorProps>();

  protected readonly editor = createPluginCredentialEditor(() => this.credential());
  protected readonly state = this.editor.view;
  protected readonly icons = { launch, view, viewOff };
  protected readonly invalidId = `plugin-credential-invalid-${(instances += 1)}`;
  protected readonly describedBy = computed(() => {
    const { descriptionId } = this.credential().field;
    const parts = [descriptionId, this.state().invalidStored ? this.invalidId : undefined];
    return parts.filter(Boolean).join(" ") || null;
  });
  /** Gets the focus back from the dialog. */
  protected readonly referenceButton = viewChild<string, ElementRef<HTMLButtonElement>>(
    "reference",
    { read: ElementRef },
  );
  private readonly field = viewChild<ElementRef<HTMLInputElement>>("field");

  protected keydown(event: KeyboardEvent): void {
    const { currentTarget } = event;
    if (
      event.key === "Enter" &&
      !isComposingKeyboardEvent(event) &&
      currentTarget instanceof HTMLInputElement &&
      this.editor.commitLiteral(currentTarget.value, "enter")
    ) {
      event.preventDefault();
    }
  }

  protected readonly clearCompositionEnd = clearCompositionEnd;

  /** The eye belongs to the field: going there does not save yet. */
  protected leave(event: FocusEvent): void {
    clearCompositionEnd(event);
    const { currentTarget, relatedTarget } = event;
    if (
      currentTarget instanceof Element &&
      relatedTarget instanceof Node &&
      currentTarget.contains(relatedTarget)
    ) {
      return;
    }
    const field = this.field()?.nativeElement;
    if (field) {
      this.editor.commitLiteral(field.value, "blur");
    }
  }
}
