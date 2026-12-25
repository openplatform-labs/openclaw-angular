import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import type { ModelProvidersView } from "../state/default-models";
import type { DiscoveryOwner } from "../state/discovery-controller";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { MODEL_SETUP_PANEL } from "./model-setup-mount";
import { ModelSetupOutlet } from "./model-setup-outlet";

/** Looks for local models and saved access on the computer of the gateway. */
@Component({
  selector: "app-discovery-dialog",
  imports: [DialogHeader, ModalDialog, ModelSetupOutlet, TranslatePipe],
  template: `
    @if (panel.component()) {
      <app-model-setup-outlet
        [firstRun]="false"
        [agentLabel]="view().discovery.agentLabel"
        [credentialChoices]="view().discovery.credentialChoices"
        (shown)="discovery().loaded(owner())"
        (closed)="discovery().finish()"
      />
    } @else {
      <openclaw-modal-dialog
        [label]="'modelSetup.discovery.title' | t"
        (modalCancel)="discovery().close()"
      >
        <div class="oc-dialog">
          <openclaw-dialog-header
            [title]="'modelSetup.discovery.title' | t"
            (closeRequest)="discovery().close()"
          />
          <div class="oc-dialog__body" role="status">{{ "common.loading" | t }}</div>
        </div>
      </openclaw-modal-dialog>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiscoveryDialog {
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();
  /** The connection and the agent that it was opened for. */
  readonly owner = input.required<DiscoveryOwner>();

  protected readonly panel = inject(MODEL_SETUP_PANEL);
  protected readonly discovery = computed(() => this.page().discovery);

  constructor() {
    this.panel.load();
    effect(() => {
      const failure = this.panel.failure();
      if (failure) untracked(() => this.discovery().failed(this.owner(), failure.error));
    });
  }
}
