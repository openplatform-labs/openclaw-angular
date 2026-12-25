import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ChannelDetail } from "./config/channel-detail";
import { PairingPrompt } from "./pairing/pairing-prompt";
import { ChannelWizard } from "./setup/channel-wizard";
import type { ChannelsProps } from "./state/channel-props";

/** The dialogs of the channels page. They are loaded when the first one opens. */
@Component({
  selector: "app-channels-dialogs",
  imports: [ChannelDetail, ChannelWizard, PairingPrompt],
  template: `
    @for (channelId of selected(); track channelId) {
      <app-channel-detail [channelId]="channelId" [view]="view()" [returnFocus]="returnFocus()" />
    }
    @if (view().canAdmin && view().wizardHost.state().phase !== "idle") {
      <app-channel-wizard [view]="view()" />
    }
    @if (view().canManagePairing && view().pairingPrompt; as prompt) {
      <app-pairing-prompt [prompt]="prompt" [view]="view()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelsDialogs {
  readonly view = input.required<ChannelsProps>();
  /** What gets the focus when the details of a channel close. */
  readonly returnFocus = input.required<(channelId: string) => HTMLElement | null>();

  /** A list, so that another channel gets a dialog of its own. */
  protected readonly selected = computed(() => {
    const channelId = this.view().selectedChannel;
    return channelId ? [channelId] : [];
  });
}
