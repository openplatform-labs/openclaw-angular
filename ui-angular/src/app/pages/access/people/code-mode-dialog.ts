import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { roleText } from "@ui/pages/access/access-text.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { QuickjsSwitch } from "./people.state";

/** Asks before the agents run their code in a sandbox, and shows the change of the config. */
@Component({
  selector: "app-access-code-mode-dialog",
  imports: [Button, CdsButton, DialogHeader, InlineAlert, ModalActions, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      width="560px"
      [label]="'accessPage.codeModeSwitchTitle' | t"
      (modalCancel)="close($event)"
    >
      <div class="oc-dialog ocid-code-mode-dialog">
        <openclaw-dialog-header
          [title]="'accessPage.codeModeSwitchTitle' | t"
          [closeDisabled]="saving()"
          (closeRequest)="close()"
        />
        <div class="oc-dialog__body ocid-code-mode-dialog__body">
          <p>{{ description() }}</p>
          <details class="ocid-access__details">
            <summary>{{ "accessPage.codeModeSwitchShowChange" | t }}</summary>
            <ul class="ocid-code-mode-dialog__changes">
              @for (agentId of agentIds(); track agentId) {
                <li>
                  <code>agents.entries.{{ agentId }}.tools.codeMode.executor</code> →
                  <code>quickjs</code>
                </li>
              }
            </ul>
          </details>
          @if (error(); as error) {
            <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
          }
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button size="md" kind="secondary" [disabled]="saving()" (click)="close()">{{
            "accessPage.cancel" | t
          }}</cds-button>
          <button
            appButton
            type="button"
            size="md"
            [busy]="saving()"
            [disabled]="refused()"
            (click)="confirm()"
          >
            {{
              (saving() ? "accessPage.codeModeSwitching" : "accessPage.codeModeSwitchConfirm") | t
            }}
          </button>
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styleUrls: ["../styles/details.css", "../styles/dialogs.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeModeDialog {
  readonly agentIds = input.required<readonly string[]>();
  readonly description = input.required<string>();
  readonly switchToQuickjs = input.required<QuickjsSwitch>();
  /** A function: the switch can end after this dialog has gone with the last affected agent. */
  readonly closeDialog = input.required<() => void>();

  protected readonly saving = signal(false);
  /** The runner is missing: another try cannot work. */
  protected readonly refused = signal(false);
  protected readonly error = signal<string | null>(null);

  protected close(event?: Event): void {
    if (this.saving()) event?.preventDefault();
    else this.closeDialog()();
  }

  protected async confirm(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    const result = await this.change();
    this.saving.set(false);
    if (result.saved) {
      this.closeDialog()();
      return;
    }
    this.refused.set(result.unavailable === true);
    this.error.set(result.error || roleText("codeModeSwitchFailed"));
  }

  private async change(): ReturnType<QuickjsSwitch> {
    try {
      return await this.switchToQuickjs()(this.agentIds());
    } catch (failure) {
      return { saved: false, error: failure instanceof Error ? failure.message : undefined };
    }
  }
}
