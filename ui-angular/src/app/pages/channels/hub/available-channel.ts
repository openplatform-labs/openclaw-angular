import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { settingsDraftFor } from "@ui/lib/config/settings-drafts.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { ChannelIcon } from "../../../shared/ui/channel-icon";
import {
  resolveChannelDescription,
  resolveChannelLabel,
  resolveChannelPicture,
} from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";

/** The row of a channel that is not set up yet: its details, and beside them the setup. */
@Component({
  selector: "app-available-channel",
  imports: [Button, ChannelIcon, TranslatePipe],
  template: `
    <button
      #detail
      type="button"
      class="channels-item__detail"
      [attr.data-channel-detail]="channelId()"
      [title]="'channels.hub.openDetails' | t"
      (click)="openDetail.emit(detail)"
    >
      <app-channel-icon [channelId]="channelId()" [label]="label()" [pictureUrl]="picture()" />
      <span class="settings-row__text">
        <span class="settings-row__title">{{ label() }}</span>
        @if (description(); as description) {
          <span class="settings-row__desc">{{ description }}</span>
        }
      </span>
    </button>
    <div class="settings-row__control">
      <button
        appButton
        type="button"
        kind="tertiary"
        [attr.aria-label]="'channels.setup.dialogLabel' | t: { channel: label() }"
        [disabled]="!view().channels.connected"
        (click)="setUp.emit()"
      >
        {{ "channels.hub.setUp" | t }}
      </button>
    </div>
  `,
  host: {
    class: "settings-row channels-item",
    "[id]": '"channelsPage.setup." + channelId()',
  },
  styles: `
    .channels-item__detail {
      display: flex;
      flex: 1;
      gap: var(--space-3);
      align-items: center;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: var(--cursor-action);

      &:hover .settings-row__title {
        text-decoration: underline;
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: 4px;
      }
    }

    /* On a phone other rows put their controls below the text. */
    :host(.settings-row.channels-item) {
      flex-wrap: nowrap;

      > .settings-row__control {
        flex: none;
        width: auto;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvailableChannel {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();
  /** With the button that was used, for the focus afterwards. */
  readonly openDetail = output<HTMLButtonElement>();
  readonly setUp = output();

  protected readonly label = computed(() => resolveChannelLabel(this.view(), this.channelId()));
  protected readonly picture = computed(() => resolveChannelPicture(this.view(), this.channelId()));
  protected readonly description = computed(() =>
    settingsDraftFor(this.view().configEdits, this.channelId())
      ? t("channels.config.unsaved")
      : resolveChannelDescription(this.view(), this.channelId()),
  );
}
