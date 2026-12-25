import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ChannelAccountSnapshot } from "@ui/api/types.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { ChannelHealthStatus } from "../hub/channel-health";
import type { ChannelHealth } from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { channelDetailPresentations } from "../state/detail-presentation";
import { channelAccounts, channelAccountTitle } from "./detail-data";

function accountHealth(account: ChannelAccountSnapshot): ChannelHealth {
  if (account.lastError) return "attention";
  if (account.running) return "running";
  return account.configured ? "configured" : "notConfigured";
}

/** The accounts of a channel with the state of each. */
@Component({
  selector: "app-channel-accounts",
  imports: [ChannelHealthStatus, SettingsGroup, SettingsRow],
  template: `
    @if (accounts().length > 0) {
      <app-settings-group>
        @for (account of accounts(); track account.id) {
          <app-settings-row info [label]="account.title">
            <span data-row-description>{{ account.facts }}</span>
            @if (account.error; as error) {
              <span data-row-description class="error">{{ error }}</span>
            }
            <app-channel-health [health]="account.health" />
          </app-settings-row>
        }
      </app-settings-group>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .error {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelAccounts {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly accounts = computed(() => {
    const channelId = this.channelId();
    const accounts = channelAccounts(channelId, this.view());
    const presentation = channelDetailPresentations.get(channelId);
    // A bundled channel says from how many accounts on they are worth a list.
    const minimum = presentation ? (presentation.accounts?.minimumCount ?? Infinity) : 1;
    if (accounts.length < minimum) return [];
    return accounts.map((account) => {
      const title = channelAccountTitle(channelId, account);
      const facts = [
        title === account.accountId ? "" : account.accountId,
        account.lastInboundAt
          ? t("channels.hub.lastMessageAgo", {
              ago: formatRelativeTimestamp(account.lastInboundAt),
            })
          : "",
      ];
      return {
        id: account.accountId,
        title,
        facts: facts.filter(Boolean).join(" · "),
        error: account.lastError ? formatUiExternalText(account.lastError) : null,
        health: accountHealth(account),
      };
    });
  });
}
