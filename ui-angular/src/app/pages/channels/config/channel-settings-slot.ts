import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import type { ChannelSettingsPresentation } from "../state/channel-props";

/** The place of the settings that the plugin of a channel draws itself. */
@Component({
  selector: "app-channel-settings-slot",
  template: "",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelSettingsSlot {
  readonly channelId = input.required<string>();
  readonly presentation = input.required<ChannelSettingsPresentation>();

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    effect((onCleanup) => {
      const presentation = this.presentation();
      const channelId = this.channelId();
      onCleanup(untracked(() => presentation.attach(channelId, nativeElement)));
    });
    effect(() => {
      getLocale();
      this.presentation().sync();
    });
  }
}
