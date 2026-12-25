import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { injectProviderCatalog } from "../../../shared/model/provider-presentation";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SensitiveInput } from "../../../shared/ui/sensitive-input";
import type { ModelProvidersView } from "../state/default-models";
import { createKeyDialog } from "../state/key-replacement";
import { ProviderMessage } from "./provider-message";

const INPUT_ID = "model-provider-new-key";

/** Asks for the API key of a provider, and offers a chat once it works. */
@Component({
  selector: "app-key-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    ModalActions,
    ModalDialog,
    ProviderIcon,
    ProviderMessage,
    SensitiveInput,
    SettingsSelect,
    TranslatePipe,
  ],
  template: `
    @if (view().addProviderOpen) {
      <openclaw-modal-dialog
        [label]="dialog.title()"
        [initialFocus]="focusTarget"
        (modalCancel)="cancel($event)"
      >
        <div class="oc-dialog" data-models-key-dialog>
          <openclaw-dialog-header
            [description]="dialog.description()"
            [closeDisabled]="dialog.busy()"
            (closeRequest)="dialog.close()"
          >
            <span dialogTitle class="title">
              <app-provider-icon [provider]="view().addProviderId" [size]="24" />
              <span>{{ providerName() }}</span>
            </span>
          </openclaw-dialog-header>
          <div class="oc-dialog__body">
            @if (!view().addStartChat) {
              @if (dialog.replacement.options(); as options) {
                <app-settings-select
                  [label]="'modelProviders.apiKey.replaceNamed' | t"
                  [disabled]="dialog.disabled()"
                  [options]="options"
                  [value]="dialog.replacement.value()"
                  (valueChange)="dialog.replacement.choose($event)"
                />
              }
              <div class="field">
                <label [attr.for]="inputId">{{ "modelProviders.apiKey.label" | t }}</label>
                <app-sensitive-input
                  size="md"
                  [inputId]="inputId"
                  [disabled]="dialog.disabled()"
                  [value]="view().addProviderKey"
                  (valueChange)="view().onAddProviderKeyChange($event)"
                />
              </div>
            }
            <app-provider-message [message]="view().messages['add']" />
          </div>
          <openclaw-modal-actions class="oc-dialog__footer">
            <cds-button
              size="md"
              kind="secondary"
              [disabled]="dialog.busy()"
              (click)="dialog.close()"
              >{{ (view().addStartChat ? "common.close" : "common.cancel") | t }}</cds-button
            >
            @if (view().addStartChat; as model) {
              <cds-button size="md" [disabled]="dialog.busy()" (click)="view().onAddStartChat()">{{
                "modelProviders.login.startChat" | t: { model: model.name }
              }}</cds-button>
            } @else {
              <cds-button size="md" [disabled]="!dialog.canSave()" (click)="dialog.save()">{{
                dialog.saveLabel()
              }}</cds-button>
            }
          </openclaw-modal-actions>
        </div>
      </openclaw-modal-dialog>
    }
  `,
  styles: `
    .title {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      overflow-wrap: anywhere;
    }

    .field {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-1);
    }

    label {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    app-settings-select {
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeyDialog {
  readonly view = input.required<ModelProvidersView>();

  protected readonly inputId = INPUT_ID;
  protected readonly dialog = createKeyDialog(this.view);
  private readonly names = injectProviderCatalog();
  protected readonly providerName = computed(() => {
    const { addProviderId, unconfiguredProviders } = this.view();
    return (
      unconfiguredProviders.find(({ id }) => id === addProviderId)?.displayName ??
      this.names.displayLabel(addProviderId)
    );
  });
  private readonly key = viewChild(SensitiveInput);
  private readonly modal = viewChild(ModalDialog);
  /** The key field takes the focus, and the dialog itself when the key works. */
  protected readonly focusTarget = () => (this.key() ? document.getElementById(INPUT_ID) : null);

  constructor() {
    // A key that works takes its field away, and the focus with it.
    afterRenderEffect(() => {
      if (this.view().addStartChat) {
        untracked(() => this.modal()?.focusContent());
      }
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.dialog.close();
  }
}
