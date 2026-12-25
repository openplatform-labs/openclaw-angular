import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { channelSnapshotEntryIsActive } from "@ui/lib/channels/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { ChannelHealthStatus } from "../hub/channel-health";
import { channelLastActivity, channelProbe, resolveChannelHealth } from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { channelDetailPresentations } from "../state/detail-presentation";

/** The line below the name of a channel: its state, and the button that checks it again. */
@Component({
  selector: "app-channel-status",
  imports: [Button, ChannelHealthStatus, TranslatePipe],
  template: `
    <span class="channels-detail__state">
      <app-channel-health [health]="health()" />
      @if (fact(); as fact) {
        <span>{{ fact }}</span>
      }
    </span>
    @if (checkable()) {
      <button
        appButton
        type="button"
        kind="ghost"
        class="channels-detail__check"
        [busy]="view().channels.channelsLoading"
        (click)="view().onRefresh(true)"
      >
        {{ "common.probe" | t }}
      </button>
    }
  `,
  host: { class: "channels-detail__status" },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-3);
      align-items: center;
      justify-content: space-between;
      min-height: 32px;
    }

    .channels-detail__state {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-2);
      align-items: center;
      min-width: 0;
    }

    /* Its text ends where the text of the dialog ends. */
    button {
      margin-inline-end: -8px;
      padding-inline: 8px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelStatusLine {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly health = computed(() => resolveChannelHealth(this.channelId(), this.view()));
  protected readonly fact = computed(() => {
    const health = this.health();
    if (health === "attention" || health === "notConfigured") return null;
    return channelProbe(this.channelId(), this.view())?.ok === true
      ? t("common.probeOk")
      : channelLastActivity(this.channelId(), this.view());
  });
  protected readonly checkable = computed(
    () =>
      channelDetailPresentations.has(this.channelId()) ||
      channelSnapshotEntryIsActive(this.view().channels.channelsSnapshot, this.channelId()),
  );
}
