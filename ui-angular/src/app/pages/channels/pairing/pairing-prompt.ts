import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { SelectPicker } from "../../../shared/select/select-picker";
import { Button } from "../../../shared/ui/button";
import { Checkbox } from "../../../shared/ui/checkbox";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ChannelsProps } from "../state/channel-props";
import { pairingAccountName } from "./pairing-text";

/** Asks before somebody is let in or turned away. */
@Component({
  selector: "app-pairing-prompt",
  imports: [
    Button,
    Checkbox,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    SelectPicker,
    TranslatePipe,
  ],
  template: `
    <openclaw-modal-dialog [label]="title()" (modalCancel)="view().onPairingPromptCancel()">
      <div class="oc-dialog channels-pairing-dialog">
        <openclaw-dialog-header
          [title]="title()"
          [description]="sender()"
          [closeDisabled]="busy()"
          (closeRequest)="view().onPairingPromptCancel()"
        />
        <div class="oc-dialog__body">
          @if (approving()) {
            <app-inline-alert tone="info" role="none">{{
              "channels.pairing.approveExplanation" | t
            }}</app-inline-alert>
            @if (prompt().request.notifySupported) {
              <app-checkbox
                class="channels-pairing-dialog__option"
                [checked]="prompt().notify"
                [label]="'channels.pairing.notifyRequester' | t"
                [disabled]="busy()"
                (checkedChange)="view().onPairingPromptChange({ notify: $event })"
              />
            }
            @if (ownerMissing() && view().canAdmin) {
              <app-checkbox
                class="channels-pairing-dialog__option"
                [checked]="prompt().bootstrapCommandOwner"
                [label]="'channels.pairing.makeCommandOwner' | t"
                [disabled]="busy()"
                (checkedChange)="view().onPairingPromptChange({ bootstrapCommandOwner: $event })"
              />
              <div class="help">{{ "channels.pairing.commandOwnerHelp" | t }}</div>
            }
            @if (people(); as people) {
              <div class="channels-pairing-dialog__link">
                <span aria-hidden="true">{{ "channels.pairing.linkPerson" | t }}</span>
                <openclaw-select-picker
                  searchable
                  [label]="'channels.pairing.linkPerson' | t"
                  [options]="people"
                  [value]="prompt().linkProfileId ?? ''"
                  [disabled]="busy()"
                  (valueChange)="view().onPairingPromptChange({ linkProfileId: $event || null })"
                />
                <div class="help">{{ "channels.pairing.linkHelp" | t }}</div>
              </div>
            }
            @if (ownerMissing() && !view().canAdmin) {
              <app-inline-alert tone="warning">{{
                "channels.pairing.commandOwnerNeedsAdmin" | t
              }}</app-inline-alert>
            }
          } @else {
            <app-inline-alert tone="warning" role="none">{{
              "channels.pairing.dismissExplanation" | t
            }}</app-inline-alert>
          }
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <button
            appButton
            type="button"
            kind="secondary"
            size="md"
            data-modal-primary-focus
            [disabled]="busy()"
            (click)="view().onPairingPromptCancel()"
          >
            {{ "common.cancel" | t }}
          </button>
          <button
            appButton
            type="button"
            size="md"
            [kind]="approving() ? 'primary' : 'danger'"
            [busy]="busy()"
            [disabled]="!view().channels.connected"
            (click)="view().onPairingPromptConfirm()"
          >
            {{ (approving() ? "channels.pairing.approve" : "channels.pairing.dismiss") | t }}
          </button>
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styles: `
    .channels-pairing-dialog__link {
      display: grid;
      gap: var(--space-1);
      color: var(--text);
    }

    .help {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingPrompt {
  readonly prompt = input.required<NonNullable<ChannelsProps["pairingPrompt"]>>();
  readonly view = input.required<ChannelsProps>();

  protected readonly approving = computed(() => this.prompt().kind === "approve");
  protected readonly title = computed(() =>
    this.approving()
      ? t("channels.pairing.approveDialogTitle")
      : t("channels.pairing.dismissDialogTitle"),
  );
  protected readonly sender = computed(() => {
    const { request } = this.prompt();
    const account = `${pairingAccountName(request)} (${request.accountId})`;
    return [request.senderId, request.channelLabel, account].join(" · ");
  });
  protected readonly busy = computed(() => {
    const { channels, mutationBusy } = this.view();
    return Boolean(
      mutationBusy?.pairing || channels.pairingBusy?.requestId === this.prompt().request.requestId,
    );
  });
  protected readonly ownerMissing = computed(
    () => this.view().channels.pairingSnapshot?.commandOwnerConfigured === false,
  );
  /** Whom the sender can be linked to: nobody, oneself, or somebody else. */
  protected readonly people = computed(() => {
    const { canAdmin, pairingLinkTargets } = this.view();
    if (!canAdmin || !pairingLinkTargets) return null;
    const { people, selfProfileId } = pairingLinkTargets;
    const self = people.find((person) => person.id === selfProfileId);
    return [
      { value: "", label: t("channels.pairing.linkNone") },
      ...(self
        ? [{ value: self.id, label: t("channels.pairing.linkSelf", { name: self.label }) }]
        : []),
      ...people
        .filter((person) => person !== self)
        .map((person) => ({ value: person.id, label: person.label })),
    ];
  });
}
