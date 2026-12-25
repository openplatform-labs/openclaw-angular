import { ChangeDetectionStrategy, Component, output } from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";

registerEnglishCatalog(registerChatSessionEnglish);

/** Asks before the conversation beside a dashboard is reset. The dashboard stays. */
@Component({
  selector: "app-chat-board-reset-confirmation",
  imports: [Button, DialogHeader, ModalActions, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      [label]="'chat.board.resetTitle' | t"
      [description]="'chat.board.resetDescription' | t"
      (modalCancel)="resolved.emit(false)"
    >
      <section class="oc-dialog board-reset-confirmation">
        <openclaw-dialog-header
          [title]="'chat.board.resetTitle' | t"
          [description]="'chat.board.resetDescription' | t"
          [closable]="false"
        />
        <openclaw-modal-actions class="oc-dialog__footer">
          <button
            data-modal-primary-focus
            appButton
            type="button"
            kind="secondary"
            (click)="resolved.emit(false)"
          >
            {{ "common.cancel" | t }}
          </button>
          <button appButton type="button" kind="primary" (click)="resolved.emit(true)">
            {{ "common.reset" | t }}
          </button>
        </openclaw-modal-actions>
      </section>
    </openclaw-modal-dialog>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBoardResetConfirmation {
  readonly resolved = output<boolean>();
}
