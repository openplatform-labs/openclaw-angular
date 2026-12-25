import { computed, inject, Injectable, type Signal } from "@angular/core";
import { patchSettings, type loadUiPreferences } from "@ui/app/settings.ts";
import { APPLICATION_RUNTIME } from "../runtime/application-runtime.token";
import { storeSignal } from "../state/store-signal";

type UiPreferences = ReturnType<typeof loadUiPreferences>;

const LIGHT_SCHEME = "(prefers-color-scheme: light)";

/** Persisted UI preferences, scoped by ui/src/app/settings.ts to the selected gateway. */
@Injectable({ providedIn: "root" })
export class SettingsService {
  private readonly store = inject(APPLICATION_RUNTIME).preferences;
  private readonly systemMode = systemColorMode();

  readonly settings = storeSignal(this.store, () => this.store.settings, { equal: Object.is });
  readonly resolvedMode = computed(() => {
    const { themeMode } = this.settings();
    return themeMode === "light" || themeMode === "dark" ? themeMode : this.systemMode();
  });

  select<Key extends keyof UiPreferences>(key: Key): Signal<UiPreferences[Key]> {
    return computed(() => this.settings()[key]);
  }

  /** Persists the patch. The bound store then publishes the normalized result. */
  patch(patch: Partial<UiPreferences>): void {
    patchSettings(patch);
  }
}

function systemColorMode(): Signal<"light" | "dark"> {
  const query = globalThis.matchMedia?.(LIGHT_SCHEME);
  return storeSignal(
    {
      subscribe: (listener) => {
        query?.addEventListener("change", listener);
        return () => query?.removeEventListener("change", listener);
      },
    },
    () => (query?.matches ? "light" : "dark"),
    { equal: Object.is },
  );
}
