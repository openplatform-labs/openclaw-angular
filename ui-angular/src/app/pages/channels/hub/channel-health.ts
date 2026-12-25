import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { CHANNEL_HEALTH, type ChannelHealth } from "../state/channel-display";

/** The state of a channel or of one of its accounts. Nothing while it is not known. */
@Component({
  selector: "app-channel-health",
  imports: [SettingsStatus, TranslatePipe],
  template: `
    @if (shown(); as shown) {
      <app-settings-status [kind]="shown.kind" [label]="shown.labelKey | t" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelHealthStatus {
  readonly health = input.required<ChannelHealth | null>();

  protected readonly shown = computed(() => {
    const health = this.health();
    return health && CHANNEL_HEALTH[health];
  });
}
