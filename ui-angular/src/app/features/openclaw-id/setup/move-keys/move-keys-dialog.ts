import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { openClawIdFeatureSignal } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { OpenClawIdErrorMessage } from "../../account/dialogs/error-message";
import { showOpenClawIdDialog } from "../../account/dialogs/open-dialog";
import { InputAttributes } from "../../people/input-attributes";
import { keepDialogFocus } from "../../people/keep-dialog-focus";
import { ClearSecret } from "./clear-secret";
import { MoveKeysState, type MoveKeysTarget, type REBIND_SERVICES } from "./move-keys.state";

/** Checks the recovery code, then shows the old and the new keys to compare. */
@Component({
  selector: "app-move-keys-dialog",
  imports: [
    CdsButton,
    CdsTextInput,
    ClearSecret,
    DialogHeader,
    InlineAlert,
    InputAttributes,
    ModalActions,
    OpenClawIdErrorMessage,
    TranslatePipe,
  ],
  template: `
    <div class="oc-dialog" [attr.aria-busy]="state.busy() ? 'true' : null">
      <openclaw-dialog-header
        [title]="'openclawId.moveToNewKeys' | t"
        [description]="'openclawId.moveKeysBody' | t: { host: state.target.hostname }"
        [closeDisabled]="state.busy()"
        (closeRequest)="state.leave()"
      />
      <div class="oc-dialog__body">
        @if (state.plan(); as plan) {
          <h3>{{ "openclawId.moveKeysConfirm" | t }}</h3>
          <dl>
            <div>
              <dt>{{ "openclawId.moveKeysRoot" | t }}</dt>
              <dd>
                <code>{{ plan.root }}</code>&ngsp;<span class="muted">{{
                  "openclawId.moveKeysRootMatches" | t
                }}</span>
              </dd>
            </div>
            @for (row of changes(); track row.label) {
              <div>
                <dt>{{ row.label }}</dt>
                <dd>
                  <code>{{ row.from }}</code> → <code>{{ row.to }}</code>
                </dd>
              </div>
            }
          </dl>
        } @else {
          <cds-text-input
            appClearSecret
            type="password"
            name="recovery-code"
            [appInputAttributes]="{ autocomplete: 'off', spellcheck: 'false' }"
            [label]="'openclawId.moveKeysKit' | t"
            [helperText]="'openclawId.moveKeysKitHint' | t"
            [value]="state.code()"
            [disabled]="state.busy()"
            (valueChange)="state.enter($event)"
            (keydown.enter)="state.check()"
          />
        }
        @if (state.refused(); as message) {
          <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
        }
        @if (state.error(); as error) {
          <app-inline-alert tone="danger"
            ><app-openclaw-id-error [error]="error"
          /></app-inline-alert>
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button kind="secondary" size="md" [disabled]="state.busy()" (click)="state.leave()">{{
          "common.cancel" | t
        }}</cds-button>
        @if (state.plan()) {
          <cds-button size="md" [disabled]="state.busy()" (click)="state.move()">{{
            "openclawId.moveKeysMove" | t
          }}</cds-button>
        } @else {
          <cds-button size="md" [disabled]="!state.canCheck()" (click)="state.check()">{{
            "openclawId.moveKeysCheck" | t
          }}</cds-button>
        }
      </openclaw-modal-actions>
    </div>
  `,
  styles: `
    h3 {
      margin: 0;
      color: var(--text-strong);
      font-size: 1em;
      font-weight: 600;
    }

    dl {
      display: grid;
      gap: 10px;
      margin: 0;
    }

    dl > div {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 16px;
      justify-content: space-between;
    }

    dt,
    .muted {
      color: var(--muted);
    }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    code {
      color: var(--text-strong);
      font-family: var(--mono);
      font-size: 0.93em;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveKeysDialog {
  protected readonly state = injectDialogState(MoveKeysState);
  protected readonly changes = computed(() => {
    const plan = this.state.plan();
    return plan
      ? [
          { label: t("openclawId.moveKeysBinding"), ...plan.bindingSeq },
          { label: t("openclawId.moveKeysEndpoint"), ...plan.endpoint },
          { label: t("openclawId.moveKeysGateway"), ...plan.gateway },
        ]
      : [];
  });

  constructor() {
    inject(ModalDialog).width.set("540px");
    keepDialogFocus(() => [this.state.plan(), this.state.busy()]);
  }
}

/** Substitute for ui/src/components/openclaw-id/move-keys-dialog.tsx. Resolves to true once moved. */
export function showMoveKeysDialog(
  target: MoveKeysTarget,
  services?: typeof REBIND_SERVICES,
): Promise<boolean> {
  const feature = openClawIdFeatureSignal();
  if (feature.aborted) {
    return Promise.resolve(false);
  }
  let state: MoveKeysState | undefined;
  return showOpenClawIdDialog<boolean>({
    label: t("openclawId.moveToNewKeys"),
    cancelValue: false,
    // The state ends with the feature itself, but not while the Gateway moves the keys.
    signal: new AbortController().signal,
    // It takes back the preparation first, then closes the dialog itself.
    canCancel: () => {
      state?.leave();
      return false;
    },
    content: MoveKeysDialog,
    createState: (finish) => (state = new MoveKeysState(target, finish, feature, services)),
  });
}
