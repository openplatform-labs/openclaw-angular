import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { DialogHeader } from "../../shared/dialogs/dialog-header";
import { ModalActions } from "../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { Button } from "../../shared/ui/button";
import { Spinner } from "../../shared/ui/spinner";
import { restoreLostFocus } from "./lost-focus";
import type { UpdateFlow } from "./update-flow";
import { UpdateGitRevisions } from "./update-git-revisions.component";
import { UpdateRunView } from "./update-run-view.component";

/**
 * Asks before the gateway or the macOS app updates, then follows the update. Port of the view in
 * ui/src/app/update-confirmation.runtime.tsx.
 *
 * It has native buttons because it belongs to the shell. Those that cannot be used yet keep the
 * focus and say why, so they have `aria-disabled` and UpdateFlow refuses the action.
 */
@Component({
  selector: "openclaw-update-dialog",
  imports: [
    Button,
    DialogHeader,
    ModalActions,
    ModalDialog,
    Spinner,
    TranslatePipe,
    UpdateGitRevisions,
    UpdateRunView,
  ],
  template: `
    @let view = flow().view();
    <openclaw-modal-dialog
      [label]="view.title"
      [description]="view.body"
      width="600px"
      (modalCancel)="flow().finish()"
    >
      <div class="oc-dialog update-run-dialog">
        <openclaw-dialog-header [title]="view.title" (closeRequest)="flow().finish()">
          <p dialogDescription class="update-run-dialog__message" aria-live="polite">
            {{ view.body }}
          </p>
        </openclaw-dialog-header>
        <div class="oc-dialog__body">
          @if (view.failureDetails; as output) {
            <details>
              <summary>{{ "updates.run.details" | t }}</summary>
              <pre
                class="update-run-dialog__output"
                tabindex="0"
                [attr.aria-label]="'updates.run.details' | t"
                >{{ output }}</pre>
            </details>
          }
          @if (view.target; as target) {
            @if (target.versions) {
              <div class="exec-approval-command update-confirmation-details">
                <div>{{ target.versions }}</div>
                <openclaw-update-git-revisions
                  [schedule]="target.updateSchedule"
                  [updateAvailable]="target.updateAvailable"
                />
              </div>
            }
          }
          @if (view.run; as run) {
            <openclaw-update-run-view
              [run]="run"
              [connected]="!view.disconnected"
              [restartScheduled]="view.restartScheduled"
              [live]="view.live"
            />
          }
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <div
            class="update-run-dialog__statuses"
            [class.update-run-dialog__statuses--report]="!view.target"
          >
            <div id="update-dialog-status" class="update-run-dialog__status" role="status">
              {{ view.status }}
            </div>
            <div class="update-run-dialog__status" role="alert">{{ view.error }}</div>
          </div>
          <button
            appButton
            data-modal-primary-focus
            type="button"
            kind="secondary"
            size="md"
            (click)="flow().finish()"
          >
            {{ view.dismissLabel }}
          </button>
          @if (view.actions.has("confirm")) {
            <button
              appButton
              type="button"
              kind="danger"
              size="md"
              [attr.aria-disabled]="view.working || view.checking || null"
              (click)="flow().confirm()"
            >
              <span class="update-run-dialog__action" [attr.data-reserve]="view.confirmLabel">
                <span>
                  @if (view.working || view.checking) {
                    <app-spinner [size]="16" />
                  }
                  {{ confirmLabel() }}
                </span>
              </span>
            </button>
          }
          @if (view.actions.has("review")) {
            <button appButton type="button" kind="tertiary" size="md" (click)="flow().review()">
              {{ "updates.reviewUpdate" | t }}
            </button>
          }
          @if (view.actions.has("check")) {
            <button
              appButton
              type="button"
              kind="tertiary"
              size="md"
              [attr.aria-disabled]="view.checking || view.disconnected || null"
              [attr.aria-describedby]="view.disconnected ? 'update-dialog-status' : null"
              (click)="flow().checkStatus()"
            >
              <span
                class="update-run-dialog__action update-run-dialog__action--with-spinner"
                [attr.data-reserve]="'updates.dialog.checkingStatus' | t"
              >
                <span>
                  @if (view.checking) {
                    <app-spinner [size]="16" />
                  }
                  {{
                    (view.checking ? "updates.dialog.checkingStatus" : "updates.dialog.checkStatus")
                      | t
                  }}
                </span>
              </span>
            </button>
          }
          @if (view.actions.has("retry")) {
            <button
              appButton
              type="button"
              size="md"
              [attr.aria-disabled]="view.checking || view.disconnected || null"
              [attr.aria-describedby]="view.disconnected ? 'update-dialog-status' : null"
              (click)="flow().retry()"
            >
              {{ "updates.dialog.retryUpdate" | t }}
            </button>
          }
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styleUrl: "./update-dialog.component.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateDialog {
  readonly flow = input.required<UpdateFlow>();

  private readonly modal = viewChild.required(ModalDialog);
  protected readonly confirmLabel = computed(() => {
    const view = this.flow().view();
    if (view.checking) {
      return t("updates.dialog.checkingStatus");
    }
    return view.working ? t("chat.updating") : view.confirmLabel;
  });

  constructor() {
    restoreLostFocus(
      () => this.flow().view(),
      () => this.modal().focusContent(),
    );
  }
}
