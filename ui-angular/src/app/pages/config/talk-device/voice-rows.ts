import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { SettingsSelectOption } from "../../../shared/settings-kit/settings-select";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { NativeSettings } from "../../device/state/native-settings";
import { createVoiceEdit } from "./voice-edit";

registerEnglishCatalog(registerSettingsEnglish);

/** In the order of the page. */
export const VOICE_TOGGLES = [
  "wakeEnabled",
  "wakeTriggersTalkMode",
  "pushToTalkEnabled",
  "talkShiftToStopEnabled",
  "talkPhaseSoundsEnabled",
  "realtimeRelayEnabled",
  "triggerChime",
  "sendChime",
  "talkEnabled",
  "talkButtonEnabled",
  "talkBackgroundEnabled",
  "speakerphoneEnabled",
] as const;

export const CHIME_TOGGLES = [
  "talkStartChimeEnabled",
  "talkEndChimeEnabled",
  "talkReplyChimeEnabled",
] as const;

export type VoiceToggle = (typeof VOICE_TOGGLES)[number] | (typeof CHIME_TOGGLES)[number];

/** A switch of the app. While a change is on its way, the next one can be made already. */
@Component({
  selector: "app-voice-toggle-row",
  imports: [SettingsToggleRow, TranslatePipe],
  template: `
    <app-settings-toggle-row
      editableWhileSaving
      [setting]="setting()"
      [label]="'configPage.deviceTalk.' + toggle() | t"
      [description]="hint()"
      [checked]="!unavailable() && edit.value()"
      [disabled]="unavailable() || unsupported()"
      [status]="edit.saving() ? 'saving' : null"
      (checkedChange)="edit.submit($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoiceToggleRow {
  readonly toggle = input.required<VoiceToggle>();

  private readonly native = inject(NativeSettings);
  private readonly voice = computed(() => this.native.snapshot()?.voice);

  protected readonly setting = computed(() => `device.voice.${this.toggle()}` as const);
  protected readonly edit = createVoiceEdit(
    () => `voice.${this.toggle()}` as const,
    () => this.voice()?.[this.toggle()] ?? false,
  );
  /** Live talk always listens, so there is no moment to announce. */
  protected readonly unavailable = computed(
    () => this.toggle() === "talkReplyChimeEnabled" && !this.voice()?.talkReplyChimeAvailable,
  );
  /** It can still be turned off where it does not work any more. */
  protected readonly unsupported = computed(() => {
    const voice = this.voice();
    return this.toggle() === "wakeEnabled" && !voice?.supported && !voice?.wakeEnabled;
  });
  protected readonly hint = computed(() => {
    if (this.toggle() === "wakeEnabled" && !this.voice()?.supported) {
      return this.native.platform() === "macos"
        ? t("configPage.deviceTalk.unsupported")
        : t("configPage.deviceTalk.unsupportedDevice");
    }
    if (this.unavailable()) {
      return t("configPage.deviceTalk.talkReplyChimeLiveHint");
    }
    return this.toggle() === "realtimeRelayEnabled"
      ? t("configPage.deviceTalk.realtimeRelayHint")
      : undefined;
  });
}

/** The microphone that the app listens to. One that is not connected now stays in the list. */
@Component({
  selector: "app-voice-microphone-row",
  imports: [SettingsSelectRow, TranslatePipe],
  template: `
    <app-settings-select-row
      editableWhileSaving
      setting="device.voice.microphone"
      [label]="'configPage.deviceTalk.microphone' | t"
      [options]="options()"
      [value]="edit.value() ?? ''"
      [status]="edit.saving() ? 'saving' : null"
      (valueChange)="edit.submit($event || null)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoiceMicrophoneRow {
  private readonly native = inject(NativeSettings);
  private readonly microphone = computed(() => this.native.snapshot()?.voice.microphone);

  protected readonly edit = createVoiceEdit(
    () => "voice.microphone",
    () => this.microphone()?.selectedId ?? null,
  );
  protected readonly options = computed((): SettingsSelectOption[] => {
    const devices = this.microphone()?.devices ?? [];
    const selected = this.edit.value();
    return [
      { value: "", label: t("configPage.deviceTalk.systemDefault") },
      ...devices.map(({ id, name }) => ({ value: id, label: name })),
      ...(selected && !devices.some(({ id }) => id === selected)
        ? [
            {
              value: selected,
              label: t("configPage.deviceTalk.disconnectedMicrophone", { id: selected }),
            },
          ]
        : []),
    ];
  });
}
