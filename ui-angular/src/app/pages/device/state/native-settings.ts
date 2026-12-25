import {
  ChangeDetectorRef,
  computed,
  inject,
  Injectable,
  linkedSignal,
  type Signal,
} from "@angular/core";
import type { NativeDeviceSettingsCapability, SettingKey } from "@ui/app/native-device-settings.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";

/** What a control shows, and what the person has chosen there. */
export type NativeChoice<T> = Signal<T> & { choose(value: T): void };

/**
 * The settings that the OpenClaw app on this device owns. In a browser there are none. The app
 * decides about every change and answers with a new snapshot.
 */
@Injectable()
export class NativeSettings {
  readonly capability: NativeDeviceSettingsCapability | null =
    inject(APPLICATION_CONTEXT).nativeDeviceSettings;
  /** Null until the app has answered. */
  readonly snapshot = this.capability
    ? storeSignal(this.capability, () => this.capability?.snapshot ?? null)
    : computed(() => null);
  readonly platform = computed(() => this.snapshot()?.device.platform);
  readonly docsUrl = computed(
    () => `https://docs.openclaw.ai/platforms/${this.platform() ?? "macos"}`,
  );

  /**
   * A choice counts until the app answers, also when the app keeps its old value. Call it in a field
   * of the component that shows the control.
   */
  choice<T>(value: Signal<T>): NativeChoice<T> {
    const view = inject(ChangeDetectorRef);
    const shown = linkedSignal({
      source: () => ({ snapshot: this.snapshot(), value: value() }),
      computation: ({ value }) => value,
    });
    const choose = (next: T) => {
      shown.set(next);
      // The app may refuse at once. A control goes back only from a choice that was drawn.
      view.detectChanges();
    };
    return Object.assign(shown.asReadonly(), { choose });
  }

  set(key: SettingKey, value: boolean | string): void {
    void this.capability?.set(key, value);
  }
}
