import { computed, signal, type Signal } from "@angular/core";
import { deviceSettingsGroupLabelKey } from "@ui/app-navigation.ts";
import type { NativeDeviceSettingsCapability } from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { projectNativeDeviceSettings } from "@ui/lib/reactive/application-native.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { UpdatesCommandPresentation } from "@ui/pages/config/updates-types.ts";

registerEnglishCatalog(registerSettingsEnglish);

export type DeviceUpdatesView = {
  readonly title: string;
  readonly version: string;
  /** Why the app cannot update itself. Null: it can. */
  readonly unavailable: { readonly reason: string | null } | null;
  readonly automatic: {
    readonly checked: boolean;
    readonly saving: boolean;
    /** The last change failed. A retry asks for the same value again. */
    readonly error: string | null;
  };
};

type Change = { readonly value: boolean; readonly error?: unknown; readonly saving: boolean };

/** Updates of the app that shows this page. Null view: the app has no updater of its own. */
export function createDeviceUpdates(
  capability: NativeDeviceSettingsCapability | null | undefined,
  captureCommandPresentation: () => UpdatesCommandPresentation,
) {
  const settings = capability ? projectNativeDeviceSettings(capability) : null;
  const change = signal<Change | null>(null);

  const view: Signal<DeviceUpdatesView | null> = computed(() => {
    const snapshot = settings?.read();
    const updates = snapshot?.updates;
    if (!snapshot || !updates) {
      return null;
    }
    const current = change();
    return {
      title: t(deviceSettingsGroupLabelKey(snapshot)),
      version: t("updates.device.versionBuild", {
        version: snapshot.device.appVersion,
        build: snapshot.device.appBuild,
      }),
      unavailable: updates.available ? null : { reason: updates.unavailableReason ?? null },
      automatic: {
        checked: current?.saving ? current.value : updates.automatic,
        saving: current?.saving === true,
        error: current && !current.saving ? formatUiError(current.error) : null,
      },
    };
  });

  async function setAutomatic(value: boolean): Promise<void> {
    if (!capability || change()?.saving) {
      return;
    }
    const { retired } = captureCommandPresentation();
    const request: Change = { value, saving: true };
    change.set(request);
    const saved = new Promise<void>((resolve, reject) => {
      void capability.set("updates.automatic", value, (error) =>
        error ? reject(error) : resolve(),
      );
    });
    let outcome: Change | null = null;
    try {
      await Promise.race([saved, retired]);
    } catch (error) {
      outcome = { value, error, saving: false };
    }
    change.update((current) => (current === request ? outcome : current));
  }

  return {
    view,
    setAutomatic,
    async retry(): Promise<void> {
      const failed = change();
      if (failed && !failed.saving) {
        await setAutomatic(failed.value);
      }
    },
    check(): void {
      capability?.checkForUpdates();
    },
  };
}

export type DeviceUpdates = ReturnType<typeof createDeviceUpdates>;
