import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { DeviceVoiceSection } from "./device-voice-section";
import { WakeWordsEditor } from "./wake-words-editor";

/**
 * The parts of the talk page that belong to a device: the voice settings of the OpenClaw app that
 * shows this page, and the wake words. It reads the shared context itself and has no inputs.
 */
@Component({
  selector: "app-talk-device-section",
  imports: [DeviceVoiceSection, WakeWordsEditor],
  template: `
    @if (native) {
      <app-device-voice-section />
    }
    <app-wake-words-editor />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkDeviceSection {
  /** A browser has no settings of its own here. */
  protected readonly native = inject(APPLICATION_CONTEXT).nativeDeviceSettings;
}
