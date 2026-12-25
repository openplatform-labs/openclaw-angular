import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import chat from "@carbon/icons/es/chat/16.js";
import { hasProviderBrandIcon, providerIdFromModelRef } from "@ui/components/provider-icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ModelSetupActivationState } from "@ui/pages/model-setup/state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ModelSetupModel } from "../state/model-setup-owner";

/** Says that the model replied, and where to go from here. */
@Component({
  selector: "app-setup-success-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    IconDirective,
    InlineAlert,
    ModalActions,
    ModalDialog,
    ProviderIcon,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <openclaw-modal-dialog
      [label]="title()"
      [description]="description()"
      (modalCancel)="view().onSuccessClose()"
    >
      <section class="oc-dialog model-setup-success" role="status">
        <openclaw-dialog-header
          [description]="activation().warning ? '' : description()"
          (closeRequest)="view().onSuccessClose()"
        >
          <ng-container ngProjectAs="[dialogTitle]">
            @if (brand(); as brand) {
              <app-provider-icon [provider]="brand" />
            }
            {{ title() }}
          </ng-container>
        </openclaw-dialog-header>
        <div class="oc-dialog__body">
          @if (activation().warning; as warning) {
            <app-inline-alert tone="warning" class="model-setup-success__warning">{{
              warning
            }}</app-inline-alert>
          }
          <div class="oc-dialog__rows">
            <div class="oc-dialog__row">
              <span class="oc-dialog__row-label">{{
                (utility() ? "modelSetup.utility.model" : "modelSetup.success.activeModel") | t
              }}</span>
              <app-settings-status kind="ok" [label]="activation().modelRef" />
            </div>
            @if (activation().latencyMs !== undefined) {
              <span class="oc-dialog__row-note">{{
                "modelSetup.success.latency" | t: { latencyMs: activation().latencyMs + "" }
              }}</span>
            }
          </div>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          @if (!view().embedded || utility()) {
            <cds-button kind="secondary" size="md" (click)="view().onSuccessClose()">{{
              "modelSetup.success.stayHere" | t
            }}</cds-button>
          }
          <cds-button size="md" data-modal-primary-focus (click)="goOn()"
            ><span>{{ action() }}</span>
            @if (!view().embedded || utility()) {
              <svg slot="icon" [appIcon]="chat"></svg>
            }
          </cds-button>
        </openclaw-modal-actions>
      </section>
    </openclaw-modal-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuccessDialog {
  readonly view = input.required<ModelSetupModel>();
  readonly activation = input.required<Extract<ModelSetupActivationState, { phase: "success" }>>();

  protected readonly chat = chat;
  protected readonly brand = computed(() => {
    const provider = providerIdFromModelRef(this.activation().modelRef);
    return provider && hasProviderBrandIcon(provider) ? provider : null;
  });
  protected readonly utility = computed(() => this.activation().modelTarget === "utility");
  protected readonly title = computed(() =>
    t(this.utility() ? "modelSetup.utility.ready" : "modelSetup.success.title"),
  );
  protected readonly description = computed(() => {
    const { modelRef, warning } = this.activation();
    return (
      warning ??
      t(this.utility() ? "modelSetup.utility.verified" : "modelSetup.success.body", { modelRef })
    );
  });
  protected readonly action = computed(() => {
    if (this.utility()) {
      return t("modelSetup.utility.openAssistant");
    }
    if (this.view().embedded) {
      return t("modelSetup.discovery.returnToModels");
    }
    return t("modelSetup.success.continueSetup");
  });

  protected goOn(): void {
    if (this.utility()) {
      this.view().onOpenSetupAssistant();
    } else {
      this.view().onOpenChat();
    }
  }
}
