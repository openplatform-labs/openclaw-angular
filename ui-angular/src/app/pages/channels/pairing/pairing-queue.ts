import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ChannelPicker } from "../../../shared/select/channel-picker";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
} from "../../../shared/settings-kit/settings-status";
import { ChannelRefresh } from "../hub/channel-refresh";
import type { ChannelsProps } from "../state/channel-props";
import { PairingRequest } from "./pairing-request";
import { pairingAccountName } from "./pairing-text";

/** The people of all channels who wait to send direct messages. */
@Component({
  selector: "app-pairing-queue",
  imports: [
    ChannelPicker,
    ChannelRefresh,
    PairingRequest,
    SelectPicker,
    SettingsEmpty,
    SettingsSection,
    SettingsSkeleton,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <div #root id="channels-pairing-requests">
      <app-settings-section
        [heading]="'channels.pairing.title' | t"
        [description]="'channels.pairing.subtitle' | t"
        [count]="snapshot()?.requests?.length || undefined"
      >
        <app-channel-refresh
          data-section-action
          [updatedAt]="view().canManagePairing ? view().channels.pairingLastSuccess : null"
          [busy]="view().channels.pairingLoading"
          [disabled]="!view().channels.connected || !view().canManagePairing"
          (refresh)="view().onPairingRefresh()"
        />
        @if (!view().canManagePairing) {
          <div class="settings-row channels-pairing-feedback" data-settings-info>
            <app-settings-status kind="warn" [label]="'channels.pairing.missingPermission' | t" />
          </div>
        } @else {
          @if (view().pairingNotice; as notice) {
            <div class="settings-row channels-pairing-feedback" role="status" data-settings-info>
              <app-settings-status kind="ok" [label]="notice" />
            </div>
          }
          @if (snapshot(); as snapshot) {
            <div class="channels-pairing-filters">
              <div>
                <span aria-hidden="true">{{ "channels.pairing.channelFilter" | t }}</span>
                <openclaw-channel-picker
                  [label]="'channels.pairing.channelFilter' | t"
                  [options]="channels()"
                  [value]="view().pairingChannelFilter ?? ''"
                  (valueChange)="view().onPairingFilterChange($event || null, null)"
                />
              </div>
              <div>
                <span aria-hidden="true">{{ "channels.pairing.accountFilter" | t }}</span>
                <openclaw-select-picker
                  [label]="'channels.pairing.accountFilter' | t"
                  [options]="accounts()"
                  [value]="view().pairingAccountFilter ?? ''"
                  [disabled]="!view().pairingChannelFilter"
                  (valueChange)="
                    view().onPairingFilterChange(view().pairingChannelFilter, $event || null)
                  "
                />
              </div>
            </div>
            @for (request of requests(); track request.requestId) {
              <app-pairing-request [request]="request" [view]="view()" />
            } @empty {
              <app-settings-empty [message]="emptyText()" />
            }
            @if (requests().length > 0) {
              <div class="channels-pairing-help">{{ limits() }}</div>
            }
          } @else if (view().channels.pairingLoading) {
            <app-settings-skeleton [rows]="2" />
          }
        }
      </app-settings-section>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .channels-pairing-filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3) var(--space-4);
      padding: var(--space-3) var(--space-4);
      border-bottom: 1px solid var(--cds-border-subtle);

      > div {
        display: grid;
        flex: 0 1 220px;
        gap: var(--space-1);
        min-width: 0;
        color: var(--muted);
        font-size: var(--control-ui-text-xs);
      }
    }

    .channels-pairing-feedback {
      min-height: 0;

      /* A sentence, unlike the states beside a row. */
      > app-settings-status {
        min-width: 0;
        white-space: normal;
      }
    }

    .channels-pairing-help {
      padding: var(--space-2) var(--space-4) var(--space-3);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      line-height: 1.5;
    }

    @media (max-width: 640px) {
      .channels-pairing-filters > div {
        flex: 1 1 160px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingQueue {
  readonly view = input.required<ChannelsProps>();

  private readonly root = viewChild.required<ElementRef<HTMLDivElement>>("root");

  protected readonly snapshot = computed(() =>
    this.view().canManagePairing ? this.view().channels.pairingSnapshot : null,
  );
  protected readonly channels = computed(() => {
    const labels = new Map(
      this.snapshot()?.accounts.map((account) => [account.channel, account.channelLabel]),
    );
    return [
      { value: "", label: t("channels.pairing.allChannels"), kind: "neutral" as const },
      ...[...labels]
        .map(([value, label]) => ({ value, label }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    ];
  });
  protected readonly accounts = computed(() => {
    const channel = this.view().pairingChannelFilter;
    const accounts = this.snapshot()?.accounts ?? [];
    return [
      { value: "", label: t("channels.pairing.allAccounts") },
      ...accounts
        .filter((account) => !channel || account.channel === channel)
        .map((account) => ({ value: account.accountId, label: pairingAccountName(account) })),
    ];
  });
  protected readonly requests = computed(() => {
    const { pairingAccountFilter, pairingChannelFilter } = this.view();
    return (this.snapshot()?.requests ?? []).filter(
      (request) =>
        (!pairingChannelFilter || request.channel === pairingChannelFilter) &&
        (!pairingAccountFilter || request.accountId === pairingAccountFilter),
    );
  });
  protected readonly emptyText = computed(() => {
    if (!this.snapshot()?.accounts.length) return t("channels.pairing.noAccounts");
    const { pairingAccountFilter, pairingChannelFilter } = this.view();
    return pairingChannelFilter || pairingAccountFilter
      ? t("channels.pairing.noFilteredRequests")
      : t("channels.pairing.noRequests");
  });
  protected readonly limits = computed(() => {
    const limits = this.snapshot()?.limits;
    return limits
      ? t("channels.pairing.limits", {
          count: String(limits.pendingPerAccount),
          minutes: String(Math.round(limits.ttlMs / 60_000)),
        })
      : "";
  });

  constructor() {
    // "Review requests" in the details of a channel scrolls here.
    afterNextRender(() => this.view().onPairingRoot(this.root().nativeElement));
  }
}
