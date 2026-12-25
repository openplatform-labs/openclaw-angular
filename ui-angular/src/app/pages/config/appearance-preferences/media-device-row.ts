import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { createSettledRead } from "../../agents/state/settled-read";
import { injectConfigProps } from "./config-props";

registerEnglishCatalog(registerChatComposerEnglish);

export type MediaDeviceKind = "microphone" | "camera";

const TEXTS = {
  microphone: {
    label: "chat.composer.microphoneInput",
    systemDefault: "chat.composer.systemDefaultMicrophone",
    fallback: "chat.composer.microphoneFallback",
    none: "chat.composer.noMicrophones",
  },
  camera: {
    label: "chat.composer.cameraInput",
    systemDefault: "chat.composer.systemDefaultCamera",
    fallback: "chat.composer.cameraFallback",
    none: "chat.composer.noCameras",
  },
} as const;

const OPENING_KEYS = new Set(["Enter", " ", "ArrowDown", "ArrowUp", "F4"]);

/**
 * The microphone or the camera that calls use. The browser tells the names of the devices only after
 * a permission, so the first use of the list asks for it.
 */
@Component({
  selector: "app-media-device-row",
  imports: [SettingsRow, SettingsSelect, TranslatePipe],
  template: `
    <app-settings-row
      [setting]="kind() === 'microphone' ? microphoneSetting : cameraSetting"
      [label]="texts().label | t"
      [description]="note()"
      [error]="failure()"
    >
      <app-settings-select
        [attr.data-settings-microphone]="kind() === 'microphone' ? '' : null"
        [attr.data-settings-camera]="kind() === 'camera' ? '' : null"
        [options]="options()"
        [value]="selected()"
        (valueChange)="choose($event)"
        (pointerdown)="$event.button === 0 ? requestAccess() : null"
        (keydown)="openingKeys.has($event.key) ? requestAccess() : null"
      />
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaDeviceRow {
  readonly kind = input.required<MediaDeviceKind>();

  private readonly props = injectConfigProps();
  protected readonly microphoneSetting = "local.realtimeTalkInputDeviceId";
  protected readonly cameraSetting = "local.realtimeTalkVideoDeviceId";
  protected readonly openingKeys = OPENING_KEYS;
  protected readonly texts = computed(() => TEXTS[this.kind()]);
  private readonly device = computed(() => this.props()[this.kind()]);
  /** The camera that was chosen, until it runs or could not be started. */
  private readonly choosing = signal<{ readonly deviceId: string } | null>(null);
  protected readonly selected = computed(
    () => this.choosing()?.deviceId ?? this.device().selectedDeviceId.trim(),
  );
  private readonly selection = createSettledRead(() => this.device().selection);
  private readonly discovery = createSettledRead(() => this.device().discovery);
  /** The state that access was asked for already. */
  private requested: object | undefined;

  protected readonly options = computed(() => {
    const { devices } = this.device();
    const selected = this.selected();
    const known = !selected || devices.some(({ deviceId }) => deviceId === selected);
    return [
      { value: "", label: t(this.texts().systemDefault) },
      ...devices.map(({ deviceId, label }) => ({ value: deviceId, label })),
      ...(known
        ? []
        : [
            {
              value: selected,
              label: t(this.texts().fallback, { number: String(devices.length + 1) }),
            },
          ]),
    ];
  });

  private readonly outcome = computed(() => {
    const selection = this.selection();
    const discovery = this.discovery();
    if (this.choosing() || selection.pending) {
      return null;
    }
    if (selection.error !== undefined) {
      return { failure: formatUiError(selection.error) };
    }
    if (discovery.pending) {
      return null;
    }
    const issue = discovery.error ?? (discovery.value ? new Error(discovery.value) : undefined);
    return { failure: issue === undefined ? null : formatUiError(issue) };
  });
  protected readonly failure = computed(() => this.outcome()?.failure ?? null);
  protected readonly note = computed(() =>
    this.outcome() && this.device().devices.length === 0 ? t(this.texts().none) : "",
  );

  protected requestAccess(): void {
    const device = this.device();
    if (!device.permissionRequired || this.requested === device) {
      return;
    }
    this.requested = device;
    const { onCameraRefresh, onMicrophoneRefresh } = this.props();
    (this.kind() === "camera" ? onCameraRefresh : onMicrophoneRefresh)();
  }

  protected choose(deviceId: string): void {
    const { onCameraSelect, onMicrophoneSelect } = this.props();
    if (this.kind() === "microphone") {
      onMicrophoneSelect(deviceId);
      return;
    }
    const attempt = { deviceId };
    this.choosing.set(attempt);
    const settle = () => {
      if (this.choosing() === attempt) this.choosing.set(null);
    };
    onCameraSelect(deviceId).then(settle, settle);
  }
}
