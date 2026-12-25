import { DestroyRef, inject, signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { SettingKey } from "@ui/app/native-device-settings.ts";
import { NativeSettings } from "./native-settings";

/** Changes of one setting that the app can refuse with a reason. Only the last one counts. */
export class NativeAttempt {
  private readonly native = inject(NativeSettings);
  private readonly failure = signal<string | null>(null);
  private readonly running = signal(false);
  private latest: object | null = null;

  readonly error = this.failure.asReadonly();
  readonly saving = this.running.asReadonly();

  constructor(private readonly key: SettingKey) {
    inject(DestroyRef).onDestroy(() => (this.latest = null));
  }

  set(value: boolean): void {
    const attempt = {};
    this.latest = attempt;
    this.failure.set(null);
    this.running.set(true);
    void this.native.capability?.set(this.key, value, (error) => {
      if (this.latest === attempt) {
        this.failure.set(error ? formatUiError(error) : null);
        this.running.set(false);
      }
    });
  }
}
