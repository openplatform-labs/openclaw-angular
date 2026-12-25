import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { CdsButton } from "../../shared/carbon/elements/button";
import { DialogHeader } from "../../shared/dialogs/dialog-header";
import { ModalActions } from "../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { returnFocusAfter } from "../login/lost-focus";
import { ShellHostsService, type ShellModal } from "../root/shell-hosts.service";

/** A proxy in front of the gateway signed the browser out. The sign-in opens in a new tab. */
@Component({
  selector: "app-browser-sign-in-dialog",
  imports: [CdsButton, DialogHeader, ModalActions, ModalDialog],
  template: `
    @let view = modal().signIn;
    <openclaw-modal-dialog
      [label]="text().title"
      [description]="text().description"
      (modalCancel)="dismiss()"
    >
      <div class="oc-dialog">
        <openclaw-dialog-header
          [title]="text().title"
          [description]="text().description"
          [closable]="false"
        />
        <div class="oc-dialog__body">
          @if (view.openedSignIn) {
            <p>{{ text().returnHint }}</p>
          }
          <p role="status" aria-live="polite" [class.reserved]="view.openedSignIn">
            {{ status() }}
          </p>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button kind="secondary" size="md" (click)="dismiss()">{{
            text().dismiss
          }}</cds-button>
          @if (view.openedSignIn) {
            <cds-button
              #checkButton
              kind="tertiary"
              size="md"
              [disabled]="view.checking"
              (click)="hosts.checkSignIn()"
              >{{ text().checkAgain }}</cds-button
            >
          }
          <cds-button size="md" (click)="hosts.signIn()">{{ text().action }}</cds-button>
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styles: `
    p {
      margin: 0;
      font-size: var(--control-ui-text-md);
      line-height: 1.45;
    }

    [role="status"] {
      color: var(--muted);
    }

    /* The result of a check does not move the buttons. */
    .reserved {
      min-height: 2lh;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserSignInDialogView {
  private readonly i18n = inject(I18nService);
  protected readonly hosts = inject(ShellHostsService);

  readonly modal = input.required<ShellModal & { kind: "browser-sign-in" }>();

  private readonly checkButton = viewChild("checkButton", { read: ElementRef<HTMLElement> });
  protected readonly text = computed(() => ({
    title: this.t("title"),
    description: this.t("description"),
    returnHint: this.t("returnHint"),
    dismiss: this.t("dismiss"),
    checkAgain: this.t("checkAgain"),
    action: this.t("action"),
  }));
  protected readonly status = computed(() => {
    const { checking, result } = this.modal().signIn;
    if (checking) {
      return this.t("checking");
    }
    switch (result) {
      case "unavailable":
        return this.t("unavailable");
      case "sign-in":
        return this.t("stillRequired");
      default:
        return "";
    }
  });

  constructor() {
    returnFocusAfter(() => this.modal().signIn.checking, this.checkButton);
  }

  protected dismiss(): void {
    this.hosts.dismiss(this.modal());
  }

  private t(key: string): string {
    return this.i18n.t(`connection.browserSignIn.${key}`);
  }
}
