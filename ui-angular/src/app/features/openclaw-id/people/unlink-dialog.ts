import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import { openClawIdFeatureSignal } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../shared/session-actions/views/dialogs/dialog-state";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Spinner } from "../../../shared/ui/spinner";
import { OpenClawIdErrorMessage } from "../account/dialogs/error-message";
import { showOpenClawIdDialog } from "../account/dialogs/open-dialog";
import { keepDialogFocus } from "./keep-dialog-focus";
import { unlinkLosesAccess, UnlinkState, type UnlinkTarget } from "./unlink.state";

/** What is lost when the Claw leaves the OpenClaw ID, and the button for it. */
@Component({
  selector: "app-unlink-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    InlineAlert,
    ModalActions,
    OpenClawIdErrorMessage,
    Spinner,
    TranslatePipe,
  ],
  template: `
    <div class="oc-dialog" [attr.aria-busy]="state.unlinking() ? 'true' : null">
      <openclaw-dialog-header
        [title]="'openclawId.unlinkTitle' | t: { host: state.hostname() }"
        [closeDisabled]="state.unlinking()"
        (closeRequest)="state.leave()"
      />
      <div class="oc-dialog__body">
        @if (state.preview()) {
          <ul data-testid="openclaw-id-unlink-warning">
            @for (loss of losses(); track $index) {
              <li>{{ loss }}</li>
            }
          </ul>
        } @else if (!state.error()) {
          <p role="status">
            <app-spinner [size]="16" />
            {{ "openclawId.unlinkLoading" | t }}
          </p>
        }
        @if (state.error(); as error) {
          <app-inline-alert tone="danger">
            <app-openclaw-id-error [error]="error" />
          </app-inline-alert>
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button
          kind="secondary"
          size="md"
          [disabled]="state.unlinking()"
          (click)="state.leave()"
          >{{ "common.cancel" | t }}</cds-button
        >
        <cds-button
          kind="danger"
          size="md"
          [disabled]="!state.canUnlink()"
          (click)="state.unlink()"
          >{{ "openclawId.unlinkConfirm" | t }}</cds-button
        >
      </openclaw-modal-actions>
    </div>
  `,
  styles: `
    .oc-dialog__body {
      overflow-wrap: anywhere;
    }

    p {
      display: flex;
      gap: 10px;
      align-items: center;
      margin: 0;
      color: var(--muted);
    }

    ul {
      display: grid;
      gap: 8px;
      margin: 0;
      padding-inline-start: 20px;
      list-style: disc;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlinkDialog {
  protected readonly state = injectDialogState(UnlinkState);
  protected readonly losses = computed(() => {
    const preview = this.state.preview();
    return preview
      ? [
          unlinkLosesAccess(preview),
          t("openclawId.unlinkAddressStops", { host: preview.hostname }),
          t("openclawId.unlinkNameRetired", { name: clawNameFromHostname(preview.hostname) }),
          t("openclawId.unlinkLocalStays"),
        ]
      : [];
  });

  constructor() {
    inject(ModalDialog).width.set("540px");
    keepDialogFocus(() => this.state.unlinking());
  }
}

/** The dialog of ui/src/components/openclaw-id/unlink-dialog.tsx. Resolves to true once unlinked. */
export function showUnlinkDialog(target: UnlinkTarget): Promise<boolean> {
  const feature = openClawIdFeatureSignal();
  if (feature.aborted) {
    return Promise.resolve(false);
  }
  let state: UnlinkState | undefined;
  return showOpenClawIdDialog<boolean>({
    label: t("openclawId.unlinkFromOpenClawId"),
    cancelValue: false,
    // The state ends with the feature itself, but not while the Gateway unlinks.
    signal: new AbortController().signal,
    canCancel: () => !state?.unlinking(),
    content: UnlinkDialog,
    createState: (finish) => (state = new UnlinkState(target, finish, feature)),
  });
}
