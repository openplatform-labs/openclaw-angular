import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import type { NativeDeviceSettingsCapability } from "@ui/app/native-device-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { showToast } from "@ui/lib/toast.ts";
import { NativeSettings } from "../../device/state/native-settings";

type Languages = { primary: string; additional: string[] };
type PendingLanguages = Partial<Languages> & {
  errors: Partial<Record<keyof Languages, string>>;
};

/** Choices that the app has not confirmed. They stay with the app when the page is left. */
const pendingLanguages = new WeakMap<NativeDeviceSettingsCapability, PendingLanguages>();

function selectionOf(capability: NativeDeviceSettingsCapability) {
  const locale = capability.snapshot?.voice.locale;
  if (!locale) {
    return null;
  }
  const pending = pendingLanguages.get(capability);
  const primary = pending?.primary ?? locale.primary;
  const additional = [...new Set(pending?.additional ?? locale.additional)].filter(
    (id) => id !== primary,
  );
  return {
    primary,
    additional,
    available: locale.available,
    error: pending?.errors.primary ?? pending?.errors.additional ?? null,
  };
}

/** Keeps every choice until the app confirms exactly that one, or says why it did not. */
function send(
  capability: NativeDeviceSettingsCapability,
  change: Partial<Languages>,
  settled: (failure: string | undefined) => void,
): void {
  const pending = pendingLanguages.get(capability) ?? { errors: {} };
  pendingLanguages.set(capability, Object.assign(pending, change));
  for (const key of ["additional", "primary"] as const) {
    const value = change[key];
    if (value === undefined) {
      continue;
    }
    delete pending.errors[key];
    void capability.set(`voice.locale.${key}`, value, (error) => {
      let failure: string | undefined;
      if (pending[key] === value) {
        if (error) {
          failure = formatUiError(error);
          pending.errors[key] = failure;
        } else {
          delete pending[key];
        }
      }
      if (
        pending.primary === undefined &&
        pending.additional === undefined &&
        pendingLanguages.get(capability) === pending
      ) {
        pendingLanguages.delete(capability);
      }
      settled(failure);
    });
  }
}

/** The languages that the app listens for: a primary one and any number of others. */
@Injectable()
export class DeviceLanguages {
  private readonly native = inject(NativeSettings);
  private readonly revision = signal(0);
  private open = true;

  /** Null when the app has no languages to choose. */
  readonly selection = computed(() => {
    this.native.snapshot();
    this.revision();
    return this.native.capability && selectionOf(this.native.capability);
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.open = false));
  }

  setPrimary(id: string): void {
    const current = this.read();
    if (current) {
      this.submit({
        primary: id,
        ...(current.additional.includes(id)
          ? { additional: current.additional.filter((other) => other !== id) }
          : {}),
      });
    }
  }

  add(id: string): void {
    const current = this.read();
    if (id && current && id !== current.primary && !current.additional.includes(id)) {
      this.submit({ additional: [...current.additional, id] });
    }
  }

  remove(id: string): void {
    const current = this.read();
    if (current) {
      this.submit({ additional: current.additional.filter((other) => other !== id) });
    }
  }

  /** Sends what the app refused once more. */
  retry(): void {
    const { capability } = this.native;
    const pending = capability && pendingLanguages.get(capability);
    if (pending) {
      this.submit({
        ...(pending.errors.primary ? { primary: pending.primary } : {}),
        ...(pending.errors.additional ? { additional: pending.additional } : {}),
      });
    }
  }

  /** The state of this moment. The signal may be one publication behind. */
  private read() {
    return this.native.capability && selectionOf(this.native.capability);
  }

  private submit(change: Partial<Languages>): void {
    const { capability } = this.native;
    if (!capability) {
      return;
    }
    let reported = false;
    send(capability, change, (failure) => {
      this.revision.update((revision) => revision + 1);
      // The row keeps the reason. The message comes once, and only while the page is open.
      if (failure && !reported && this.open) {
        reported = true;
        showToast({ severity: "error", message: failure });
      }
    });
    this.revision.update((revision) => revision + 1);
  }
}
