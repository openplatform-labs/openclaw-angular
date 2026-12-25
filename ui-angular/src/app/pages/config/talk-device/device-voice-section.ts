import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { deviceSettingsGroupLabelKey } from "@ui/app-navigation.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { NativeSettings } from "../../device/state/native-settings";
import { DeviceLanguages } from "./device-languages";
import { VoiceLanguageRows } from "./language-rows";
import { CHIME_TOGGLES, VOICE_TOGGLES, VoiceMicrophoneRow, VoiceToggleRow } from "./voice-rows";

registerEnglishCatalog(registerSettingsEnglish);

/**
 * How the OpenClaw app on this device listens: only the settings that it has told about. The test of
 * the microphone, with its level, is a window of the app.
 */
@Component({
  selector: "app-device-voice-section",
  imports: [
    CdsButton,
    InlineAlert,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
    VoiceLanguageRows,
    VoiceMicrophoneRow,
    VoiceToggleRow,
  ],
  template: `
    <app-settings-section [heading]="heading() | t">
      @if (voice(); as voice) {
        @for (toggle of toggles(); track toggle) {
          <app-voice-toggle-row [toggle]="toggle" />
        }
        @if (voice.talkStartChimeEnabled !== undefined) {
          <div role="group" [attr.aria-label]="'configPage.deviceTalk.statusChimes' | t">
            <app-settings-row info [label]="'configPage.deviceTalk.statusChimes' | t" />
            <div class="settings-subrows">
              @for (toggle of chimes; track toggle) {
                <app-voice-toggle-row [toggle]="toggle" />
              }
            </div>
          </div>
        }
        @if (voice.microphone) {
          <app-voice-microphone-row />
        }
        <app-voice-language-rows />
        @if (voice.microphone) {
          <app-settings-row
            setting="talkPage.microphoneTest"
            [label]="'configPage.deviceTalk.microphoneTest' | t"
          >
            <cds-button size="sm" kind="tertiary" (click)="testMicrophone()">{{
              "configPage.deviceTalk.microphoneTest" | t
            }}</cds-button>
          </app-settings-row>
        }
      } @else {
        <app-settings-row info role="status" [label]="'common.loading' | t" />
      }
      @if (languages.selection()?.error; as reason) {
        <app-inline-alert data-section-footer tone="danger" role="note">
          {{ reason }}
          <cds-button data-alert-action size="sm" kind="tertiary" (click)="languages.retry()">{{
            "common.retry" | t
          }}</cds-button>
        </app-inline-alert>
      }
    </app-settings-section>
  `,
  providers: [NativeSettings, DeviceLanguages],
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceVoiceSection {
  private readonly native = inject(NativeSettings);
  protected readonly languages = inject(DeviceLanguages);
  protected readonly chimes = CHIME_TOGGLES;

  protected readonly voice = computed(() => this.native.snapshot()?.voice);
  protected readonly heading = computed(() => deviceSettingsGroupLabelKey(this.native.snapshot()));
  protected readonly toggles = computed(() => {
    const voice = this.voice();
    return VOICE_TOGGLES.filter((toggle) => voice?.[toggle] !== undefined);
  });

  protected testMicrophone(): void {
    this.native.capability?.openPanel("microphone-test");
  }
}
