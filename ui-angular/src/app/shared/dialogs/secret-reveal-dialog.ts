import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SecretRevealService, type SecretReveal } from "../../core/dialogs/secret-reveal.service";
import { CdsButton } from "../carbon/elements/button";
import { CopyButton } from "../ui/copy-button";
import { InlineAlert } from "../ui/inline-alert";
import { DialogHeader } from "./dialog-header";
import { ModalActions } from "./modal-actions";
import { ModalDialog } from "./modal-dialog";

/** Shows a secret one time. While it is there, only the button at the end closes the dialog. */
@Component({
  selector: "openclaw-secret-reveal-dialog",
  imports: [
    CdsButton,
    CopyButton,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    TranslatePipe,
  ],
  template: `
    @let shown = reveal();
    <openclaw-modal-dialog
      [label]="shown.title"
      [description]="shown.message"
      (modalCancel)="cancel($event)"
    >
      <div class="oc-dialog">
        <openclaw-dialog-header
          [title]="shown.title"
          [description]="shown.message"
          [closable]="!shown.secret"
          (closeRequest)="acknowledge()"
        />
        <div class="oc-dialog__body">
          @if (shown.callout) {
            <app-inline-alert class="callout" tone="info">{{ shown.callout }}</app-inline-alert>
          }
          @if (shown.secret) {
            <div class="value">
              <code>{{ shown.secret }}</code>
              <app-copy-button [text]="shown.secret" [label]="'common.copy' | t" />
            </div>
            @if (shown.dismissHint) {
              <p class="hint">
                <span class="room" aria-hidden="true">{{ shown.dismissHint }}</span>
                <span role="status">{{ refused() ? shown.dismissHint : "" }}</span>
              </p>
            }
          }
          @if (shown.note) {
            <p class="note">{{ shown.note }}</p>
          }
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button
            data-modal-primary-focus
            size="md"
            [kind]="shown.secret ? 'primary' : 'secondary'"
            (click)="acknowledge()"
            >{{ shown.acknowledgeLabel }}</cds-button
          >
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styles: `
    .callout {
      text-wrap: balance;
    }

    .value {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--secondary);
    }

    code {
      flex: 1;
      min-width: 0;
      font-family: var(--mono);
      font-size: 13px;
      line-height: 1.5;
      overflow-wrap: anywhere;
      user-select: all;
    }

    .hint,
    .note {
      margin: 0;
      font-size: 12px;
      line-height: 1.5;
    }

    /* The hint has its room from the start, so that the button below stays where it is. */
    .hint {
      display: grid;
      color: var(--warn);

      > span {
        grid-area: 1 / 1;
      }
    }

    .room {
      visibility: hidden;
    }

    .note {
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretRevealDialog {
  private readonly secrets = inject(SecretRevealService);

  readonly reveal = input.required<SecretReveal>();

  private readonly current = computed(() => this.secrets.current() === this.reveal());
  protected readonly refused = computed(() => this.current() && this.secrets.dismissRefused());

  protected acknowledge(): void {
    if (this.current()) {
      this.secrets.acknowledge();
    }
  }

  protected cancel(event: Event): void {
    if (this.current() && !this.secrets.dismiss()) {
      event.preventDefault();
    }
  }
}
