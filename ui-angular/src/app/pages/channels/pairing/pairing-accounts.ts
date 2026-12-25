import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import type { ChannelsProps } from "../state/channel-props";
import { pairingAccountName } from "./pairing-text";

/** How many people wait at each account of a channel, in the details of the channel. */
@Component({
  selector: "app-pairing-accounts",
  imports: [Button, SettingsDisclosure, SettingsRow, SettingsStatus, TranslatePipe],
  template: `
    @if (accounts().length > 0) {
      <app-settings-disclosure info [label]="'channels.pairing.detailTitle' | t" [(open)]="open">
        <p class="channels-pairing-help">{{ "channels.pairing.detailSubtitle" | t }}</p>
        @for (account of accounts(); track account.accountId) {
          <app-settings-row info [label]="account.name" [description]="account.detail">
            <app-settings-status
              [kind]="account.pending > 0 ? 'warn' : 'muted'"
              [label]="
                account.pending > 0
                  ? ('channels.pairing.pendingCount' | t: { count: account.pending.toString() })
                  : ('channels.pairing.noPending' | t)
              "
            />
            <button
              appButton
              type="button"
              kind="tertiary"
              (click)="view().onPairingReviewAccount(channelId(), account.accountId)"
            >
              {{ "channels.pairing.review" | t }}
            </button>
          </app-settings-row>
        }
      </app-settings-disclosure>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .channels-pairing-help {
      margin: 0;
      padding: 0 0 var(--space-1);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      line-height: 1.5;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingAccounts {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly accounts = computed(() => {
    const snapshot = this.view().canManagePairing ? this.view().channels.pairingSnapshot : null;
    if (!snapshot) return [];
    const pending = new Map<string, number>();
    for (const request of snapshot.requests) {
      if (request.channel !== this.channelId()) continue;
      pending.set(request.accountId, (pending.get(request.accountId) ?? 0) + 1);
    }
    return snapshot.accounts
      .filter((account) => account.channel === this.channelId())
      .map((account) => {
        const name = pairingAccountName(account);
        return {
          accountId: account.accountId,
          name,
          detail: name === account.accountId ? "" : account.accountId,
          pending: pending.get(account.accountId) ?? 0,
        };
      });
  });
  private readonly waiting = computed(() => this.accounts().some((account) => account.pending > 0));
  /** Opens when somebody starts to wait. In between it is up to the person. */
  protected readonly open = linkedSignal(() => this.waiting());
}
