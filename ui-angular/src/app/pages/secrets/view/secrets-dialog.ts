import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { Checkbox } from "../../../shared/ui/checkbox";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RadioGroup, type RadioOption } from "../../../shared/ui/radio-group";
import {
  SecretsPageStore,
  type SecretsDialogMode,
  type SecretsStoreDraft,
} from "../state/secrets-page.store";

const TITLES: Record<SecretsDialogMode, string> = {
  add: "secretsStore.addDialogTitle",
  edit: "secretsStore.editDialogTitle",
  hosts: "secretsStore.editAllowedHosts",
  bulk: "secretsStore.bulk",
};

/**
 * Adds or edits an entry, changes the hosts of a protected one, or adds many at once. What is typed
 * stays in the store of the page, which forgets it when the dialog ends. The fields are native: the
 * browser must not send a secret to a spelling service, and only a field itself can say so.
 */
@Component({
  selector: "app-secrets-dialog",
  imports: [
    Button,
    CdsButton,
    Checkbox,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    RadioGroup,
    TranslatePipe,
  ],
  templateUrl: "./secrets-dialog.html",
  styleUrls: ["../../../shared/config-form/styles/field.css", "./secrets-dialog.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretsDialog {
  readonly mode = input.required<SecretsDialogMode>();

  protected readonly store = inject(SecretsPageStore);
  protected readonly title = computed(() => t(TITLES[this.mode()]));
  protected readonly description = computed(() => {
    const mode = this.mode();
    if (mode === "bulk") return "";
    return t(mode === "hosts" ? "secretsStore.allowedHostsEditHint" : "secretsStore.hint");
  });
  protected readonly kinds = computed((): RadioOption<SecretsStoreDraft["kind"]>[] => [
    {
      value: "secret",
      label: t("secretsStore.protectedSecret"),
      description: t("secretsStore.protectedSecretHint"),
    },
    {
      value: "env",
      label: t("secretsStore.agentReadable"),
      description: t("secretsStore.agentReadableHint"),
    },
  ]);

  /** Names are upper case. The cursor stays where the person is typing. */
  protected typeName(field: HTMLInputElement): void {
    const { selectionStart, selectionEnd } = field;
    this.store.patchDraft({ name: field.value });
    field.value = this.store.draft().name;
    field.setSelectionRange(selectionStart, selectionEnd);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.store.canSubmit()) void this.store.submit();
  }

  protected close(event?: Event): void {
    this.store.closeDialog();
    // The store keeps the editor while it is saving.
    if (this.store.dialogMode()) event?.preventDefault();
  }
}
