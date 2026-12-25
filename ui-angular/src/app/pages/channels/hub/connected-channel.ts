import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { settingsDraftFor } from "@ui/lib/config/settings-drafts.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ChannelIcon } from "../../../shared/ui/channel-icon";
import {
  channelLastActivity,
  resolveChannelDetailLabel,
  resolveChannelHealth,
  resolveChannelLabel,
  resolveChannelPicture,
} from "../state/channel-display";
import type { ChannelsProps } from "../state/channel-props";
import { ChannelHealthStatus } from "./channel-health";

/** The row of a channel that is set up. The whole row opens its details. */
@Component({
  selector: "button[appConnectedChannel]",
  imports: [ChannelHealthStatus, ChannelIcon, IconDirective],
  template: `
    <app-channel-icon [channelId]="channelId()" [label]="label()" [pictureUrl]="picture()" />
    <span class="settings-row__text">
      <span class="settings-row__title">{{ label() }}</span>
      <span class="settings-row__desc">{{ description() }}</span>
    </span>
    <span class="settings-row__control">
      <app-channel-health [health]="health()" />
      <span class="settings-row__chevron"><svg [appIcon]="chevronRight"></svg></span>
    </span>
  `,
  // The row of the settings kit has no place for a picture before its text.
  styleUrl: "../../../shared/settings-kit/styles/row.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    type: "button",
    class: "settings-row settings-row--nav channels-item",
    "[id]": '"channelsPage.channel." + channelId()',
    "[attr.data-channel-detail]": "channelId()",
    "(click)": "openDetail.emit(button)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedChannel {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();
  /** With the row, for the focus afterwards. */
  readonly openDetail = output<HTMLButtonElement>();

  protected readonly button = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;

  protected readonly chevronRight = chevronRight;
  protected readonly label = computed(() => resolveChannelLabel(this.view(), this.channelId()));
  protected readonly picture = computed(() => resolveChannelPicture(this.view(), this.channelId()));
  protected readonly health = computed(() => resolveChannelHealth(this.channelId(), this.view()));
  protected readonly description = computed(() => {
    const id = this.channelId();
    const view = this.view();
    const problem = view.channels.channelsSnapshot?.statusIssues?.find(
      (issue) => issue.channel === id,
    );
    const issue = problem ? formatUiExternalText(problem.message) : null;
    if (settingsDraftFor(view.configEdits, id)) {
      return issue
        ? t("channels.config.unsavedWithDetail", { detail: issue })
        : t("channels.config.unsaved");
    }
    return (
      issue ??
      channelLastActivity(id, view) ??
      resolveChannelDetailLabel(view, id) ??
      t("channels.hub.openDetails")
    );
  });
}
