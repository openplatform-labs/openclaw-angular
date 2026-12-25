import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { WizardDialog, type WizardViewProps } from "../../../shared/step-dialog/wizard-dialog";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { CandidateSection } from "./candidate-section";
import { ConfiguredSection } from "./configured-section";
import { DiscoveryContent } from "./discovery-content";
import { canSetUp, foundModels } from "./setup-access";
import { SetupNotices } from "./setup-notices";
import { SuccessDialog } from "./success-dialog";

registerEnglishCatalog(registerModelSetupEnglish);

/**
 * What `createModelSetup()` shows: in the first run what was found, and one dialog at a time out of
 * the search, the wizard and the result.
 */
@Component({
  selector: "app-model-setup-view",
  imports: [
    CandidateSection,
    ConfiguredSection,
    DialogHeader,
    DiscoveryContent,
    ModalDialog,
    SetupNotices,
    SuccessDialog,
    TranslatePipe,
    WizardDialog,
  ],
  template: `
    @if (view().firstRun) {
      @if (!view().discoveryOpen) {
        <app-setup-notices [view]="view()" [withoutVerify]="configuredModel() !== null" />
      }
      <div class="model-setup__results" [class.model-setup__results--below]="view().resultsBelow">
        @if (configuredModel(); as model) {
          <app-configured-section [view]="view()" [model]="model" />
        }
        @if (candidates(); as result) {
          <app-candidate-section [view]="view()" [result]="result" />
        }
      </div>
    }
    @if (discovering()) {
      <openclaw-modal-dialog
        width="640px"
        [label]="'modelSetup.discovery.title' | t"
        (modalCancel)="view().onClose()"
        (overlay-after-show)="shown($event)"
      >
        <div class="oc-dialog model-setup-discovery" [class.steady]="allowed()">
          <openclaw-dialog-header
            [title]="'modelSetup.discovery.title' | t"
            [description]="'modelSetup.discovery.description' | t: { agent: view().agentLabel }"
            (closeRequest)="view().onClose()"
          />
          <app-discovery-content class="oc-dialog__body" [view]="view()" />
        </div>
      </openclaw-modal-dialog>
    }
    <div class="model-setup__dialogs">
      <app-wizard-dialog [wizard]="wizard()" />
    </div>
    @if (success(); as activation) {
      <app-setup-success-dialog [view]="view()" [activation]="activation" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .model-setup__dialogs {
      display: contents;
    }

    .model-setup__results {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      min-width: 0;

      &:empty {
        display: none;
      }
    }

    .model-setup__results--below {
      order: 1;
    }

    .model-setup-discovery {
      max-height: min(720px, calc(100dvh - 48px));

      /* The search takes a while and brings much. The dialog does not grow meanwhile. */
      &.steady {
        height: min(720px, calc(100dvh - 48px));
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSetupView {
  readonly view = input.required<ModelSetupModel>();

  protected readonly allowed = computed(() => canSetUp(this.view()));
  protected readonly success = computed(() => {
    const { activation } = this.view();
    return activation.phase === "success" ? activation : null;
  });
  protected readonly discovering = computed(
    () =>
      this.view().discoveryOpen && this.view().wizard.phase === "idle" && this.success() === null,
  );
  protected readonly configuredModel = computed(() => {
    const configured = foundModels(this.view())?.configuredModel;
    const { verify } = this.view();
    if (!configured || this.success()) {
      return null;
    }
    return verify.phase === "ok" ? verify.modelRef : configured;
  });
  protected readonly candidates = computed(() =>
    this.allowed() ? foundModels(this.view()) : null,
  );
  protected readonly wizard = computed((): WizardViewProps => {
    const view = this.view();
    return {
      mode: view.wizardMode,
      state: view.wizard,
      busy: view.wizardBusy,
      refreshWarning: view.refreshWarning,
      cancellationNotice: view.cancellationNotice,
      value: view.wizardValue,
      onValueChange: view.onWizardValueChange,
      onAnswer: view.onWizardAnswer,
      onCancel: view.onWizardCancel,
      onClose: view.onWizardClose,
    };
  });

  /** Menus inside the dialog say so too. */
  protected shown(event: Event): void {
    if (event.target === event.currentTarget) {
      this.view().onDiscoveryShown();
    }
  }
}
