import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ChannelsPairingRequest } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { ChannelFacts } from "../config/channel-facts";
import type { ChannelsProps } from "../state/channel-props";
import { pairingAccountName, pairingTime } from "./pairing-text";

/** Somebody who asked to send direct messages, with the two answers. */
@Component({
  selector: "app-pairing-request",
  imports: [Button, ChannelFacts, TranslatePipe],
  template: `
    <div class="channels-pairing-request__main">
      <div class="settings-row__text">
        <span class="settings-row__title">{{ request().senderId }}</span>
        <span class="settings-row__desc"
          >{{ request().senderLabel }} · {{ request().channelLabel }} · {{ account() }} ({{
            request().accountId
          }})</span
        >
        <span class="settings-row__desc">{{ times() }}</span>
      </div>
      <div class="settings-row__control channels-pairing-request__actions">
        @for (action of actions(); track action.kind) {
          <button
            appButton
            type="button"
            [kind]="action.kind === 'approve' ? 'primary' : 'tertiary'"
            [attr.aria-label]="action.name"
            [busy]="action.busy"
            [disabled]="action.disabled"
            (click)="action.run(request())"
          >
            {{ action.label }}
          </button>
        }
      </div>
    </div>
    @if (metadata().length > 0) {
      <details class="channels-pairing-request__details">
        <summary>{{ "channels.pairing.senderDetails" | t }}</summary>
        <app-channel-facts [facts]="metadata()" />
      </details>
    }
  `,
  host: {
    class: "settings-row settings-row--stacked channels-pairing-request",
    "[id]": '"channelsPage.pairingRequests." + request().requestId',
  },
  styles: `
    :host(.channels-pairing-request) {
      align-items: stretch;
    }

    .channels-pairing-request__main {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      justify-content: space-between;
      width: 100%;
    }

    .channels-pairing-request__actions {
      flex: none;
      flex-wrap: wrap;
    }

    .settings-row__title,
    .settings-row__desc {
      overflow-wrap: anywhere;
    }

    .channels-pairing-request__details {
      width: 100%;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);

      > summary {
        width: fit-content;
        border-radius: var(--radius-sm);
        cursor: var(--cursor-action);

        &:focus-visible {
          outline: 2px solid var(--ring);
          outline-offset: 2px;
        }
      }
    }

    @media (max-width: 640px) {
      .channels-pairing-request__main {
        flex-direction: column;
        align-items: stretch;
      }

      .channels-pairing-request__actions {
        justify-content: flex-start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingRequest {
  readonly request = input.required<ChannelsPairingRequest>();
  readonly view = input.required<ChannelsProps>();

  protected readonly account = computed(() => pairingAccountName(this.request()));
  protected readonly times = computed(() => {
    const { createdAt, expiresAt } = this.request();
    return [
      t("channels.pairing.requested", { ago: pairingTime(createdAt) }),
      t("channels.pairing.expires", { ago: pairingTime(expiresAt) }),
    ].join(" · ");
  });
  protected readonly metadata = computed(() =>
    Object.entries(this.request().metadata ?? {}).map(([label, value]) => ({ label, value })),
  );
  protected readonly actions = computed(() => {
    const view = this.view();
    const { channelLabel, requestId, senderId } = this.request();
    const { connected, pairingBusy } = view.channels;
    return (["approve", "dismiss"] as const).map((kind) => {
      const busy = pairingBusy?.action === kind && pairingBusy.requestId === requestId;
      return {
        kind,
        busy,
        disabled: !connected || (Boolean(pairingBusy) && !busy) || !view.canManagePairing,
        label: t(`channels.pairing.${kind}`),
        name: t(`channels.pairing.${kind}Aria`, {
          sender: senderId,
          channel: channelLabel,
          account: this.account(),
        }),
        run: kind === "approve" ? view.onPairingApprove : view.onPairingDismiss,
      };
    });
  });
}
