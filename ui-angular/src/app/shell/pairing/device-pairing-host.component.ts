import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { DialogHeader } from "../../shared/dialogs/dialog-header";
import { ModalActions } from "../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { Button } from "../../shared/ui/button";
import { LazyPart } from "../outlet/lazy-part";
import { DEVICE_PAIRING_VIEW, type DevicePairing } from "./device-pairing";

/**
 * Opens the dialog for a new device, and takes its place while its code loads. Port of
 * ui/src/app/app-shell-device-pair-setup.tsx.
 */
@Component({
  selector: "app-device-pairing-host",
  imports: [Button, DialogHeader, ModalActions, ModalDialog, NgComponentOutlet, TranslatePipe],
  template: `
    @if (pairing().open) {
      @if (view(); as view) {
        <ng-container
          [ngComponentOutlet]="view"
          [ngComponentOutletInputs]="{ pairing: pairing() }"
        />
      } @else {
        <openclaw-modal-dialog
          [label]="'devices.pairing.title' | t"
          [description]="message() | t"
          (modalCancel)="pairing().close()"
        >
          <section class="oc-dialog" [attr.aria-busy]="failure() ? null : 'true'">
            <openclaw-dialog-header [title]="'devices.pairing.title' | t" [closable]="false" />
            <div class="oc-dialog__body" role="status">{{ message() | t }}</div>
            <openclaw-modal-actions class="oc-dialog__footer">
              <button
                appButton
                data-modal-primary-focus
                type="button"
                kind="secondary"
                size="md"
                (click)="pairing().close()"
              >
                {{ "common.close" | t }}
              </button>
              @if (failedBefore()) {
                <button
                  appButton
                  type="button"
                  size="md"
                  [busy]="failure()?.retrying ?? true"
                  (click)="retry()"
                >
                  {{ (failure()?.stale ? "common.reload" : "common.retry") | t }}
                </button>
              }
            </openclaw-modal-actions>
          </section>
        </openclaw-modal-dialog>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicePairingHost {
  readonly pairing = input.required<DevicePairing>();

  private readonly part = new LazyPart({ load: inject(DEVICE_PAIRING_VIEW) });
  protected readonly view = computed(() => {
    const state = this.part.state();
    return state.status === "ready" ? state.value : null;
  });
  protected readonly failure = computed(() => {
    const state = this.part.state();
    return state.status === "error" ? state : null;
  });
  /** Keeps the button in its place, and with it the focus, during the next attempt. */
  protected readonly failedBefore = linkedSignal<{ open: boolean; failed: boolean }, boolean>({
    source: () => ({ open: this.opened(), failed: this.failure() !== null }),
    computation: ({ open, failed }, previous) => open && (failed || previous?.value === true),
  });
  /** An i18n key. */
  protected readonly message = computed(() => {
    const failure = this.failure();
    if (!failure) {
      return "common.loading";
    }
    return failure.stale ? "lazyView.staleSubtitle" : "devices.pairing.loadFailed";
  });
  private readonly opened = computed(() => this.pairing().open);

  constructor() {
    effect(() => {
      const open = this.opened();
      untracked(() => {
        if (open) {
          this.part.open();
        } else if (!this.view()) {
          // The next opening tries again. A view that arrived stays.
          this.part.close();
        }
      });
    });
  }

  protected retry(): void {
    void this.part.retry();
  }
}
