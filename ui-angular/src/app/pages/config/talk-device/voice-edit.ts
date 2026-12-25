import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  type Signal,
} from "@angular/core";
import type { SettingKey } from "@ui/app/native-device-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { showToast } from "@ui/lib/toast.ts";
import { NativeSettings } from "../../device/state/native-settings";

export type VoiceEdit<T> = {
  /** The choice of the person while the app has not answered, then what the app says. */
  readonly value: Signal<T>;
  readonly saving: Signal<boolean>;
  submit(value: T): void;
};

/**
 * One voice setting of the app. A change shows at once, and a second one does not wait for the
 * first: only the answer to the newest counts. What is still on its way when the page is left no
 * longer reports here. Call it in an injection context.
 */
export function createVoiceEdit<T extends boolean | string | null>(
  key: () => SettingKey,
  saved: () => T,
): VoiceEdit<T> {
  const native = inject(NativeSettings);
  const injector = inject(Injector);
  const newest = signal<{ readonly value: T } | null>(null);
  inject(DestroyRef).onDestroy(() => newest.set(null));

  return {
    value: computed(() => {
      const edit = newest();
      return edit ? edit.value : saved();
    }),
    saving: computed(() => newest() !== null),
    submit(value) {
      const edit = { value };
      newest.set(edit);
      // Angular writes to a control only what differs from its last write. So an answer has to wait
      // until the choice was drawn, or the control would keep it when the app refuses it at once.
      const drawn = new Promise<void>((resolve) => {
        afterNextRender({ read: () => resolve() }, { injector });
      });
      void native.capability?.set(key(), value, (error) => {
        void drawn.then(() => {
          if (newest() !== edit) {
            return;
          }
          newest.set(null);
          if (error) {
            showToast({ severity: "error", message: formatUiError(error) });
          }
        });
      });
    },
  };
}
