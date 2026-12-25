import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ConnectCommand } from "../../../shell/login/connect-command";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/**
 * The command that goes on with the session in a terminal. Source:
 * ui/src/pages/chat/components/continue-in-terminal-dialog.tsx.
 */
@Component({
  selector: "app-continue-in-terminal-dialog",
  imports: [CdsButton, ConnectCommand, ModalActions, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      [label]="'chat.sessionHeader.continueInTerminal.title' | t"
      [description]="'chat.sessionHeader.continueInTerminal.description' | t"
      (modalCancel)="dismiss.emit()"
    >
      <section class="card">
        <header>
          <h2>{{ "chat.sessionHeader.continueInTerminal.title" | t }}</h2>
          <p>{{ "chat.sessionHeader.continueInTerminal.description" | t }}</p>
        </header>
        <app-connect-command [command]="command()" />
        <p>{{ "chat.sessionHeader.continueInTerminal.authNote" | t }}</p>
        <openclaw-modal-actions>
          <cds-button kind="primary" size="md" (click)="dismiss.emit()">{{
            "common.close" | t
          }}</cds-button>
        </openclaw-modal-actions>
      </section>
    </openclaw-modal-dialog>
  `,
  styles: `
    .card {
      display: grid;
      gap: 18px;
      padding: 24px;
    }

    h2,
    p {
      margin: 0;
    }

    p {
      margin-block-start: 6px;
      color: var(--muted);
    }

    app-connect-command {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContinueInTerminalDialog {
  readonly command = input.required<string>();
  /** Close, Escape or a click beside the dialog. */
  readonly dismiss = output();
}
