import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { createChatOutboxRecovery, type RecoveryHost } from "./chat-outbox-recovery";

/**
 * Messages and drafts that were saved but lost their conversation, with restore and delete:
 *
 *     <openclaw-chat-outbox-recovery [state]="host" [identity]="identity()"
 *       (restored)="restoreComposer()" />
 *
 * `identity` is `chatOutboxRecoveryIdentity(state)`. It takes no place while there is nothing to
 * recover.
 *
 * Port of ui/src/pages/chat/chat-outbox-recovery.tsx.
 */
@Component({
  selector: "openclaw-chat-outbox-recovery",
  imports: [Button, TranslatePipe],
  template: `
    @let rows = recovery.rows();
    @let error = recovery.error();
    @if (rows.length > 0 || error) {
      <div class="chat-outbox-recovery">
        @if (error) {
          <div class="chat-outbox-recovery__error" role="alert" [title]="error">{{ error }}</div>
        }
        @for (row of rows; track row.key) {
          <div class="chat-outbox-recovery-row" [title]="row.updatedLabel">
            <span class="chat-outbox-recovery__kind">{{ row.kindLabel }}</span>
            <span class="chat-outbox-recovery__preview">{{ row.preview }}</span>
            @if (row.sourceLabel) {
              <span class="chat-outbox-recovery__source">{{ row.sourceLabel }}</span>
            }
            <div class="chat-outbox-recovery__actions">
              <button
                appButton
                type="button"
                kind="ghost"
                [disabled]="recovery.busy() || !recovery.canRecover()"
                (click)="recovery.restore(row.entry)"
              >
                {{ "chat.outboxRecoveryRestore" | t }}
              </button>
              <button
                appButton
                type="button"
                kind="ghost"
                [disabled]="recovery.busy() || !recovery.canRecover()"
                (click)="recovery.discard(row.entry)"
              >
                {{ "chat.outboxRecoveryDelete" | t }}
              </button>
            </div>
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./styles/outbox-recovery.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneOutboxRecovery {
  readonly state = input.required<RecoveryHost>();
  /** Changes whenever the account, conversation or physical session changes. */
  readonly identity = input.required<string>();
  /** The saved input is now the stored draft or queue of the open chat. */
  readonly restored = output();

  protected readonly recovery = createChatOutboxRecovery({
    host: () => this.state(),
    identity: () => this.identity(),
    onRestored: () => this.restored.emit(),
  });
}
