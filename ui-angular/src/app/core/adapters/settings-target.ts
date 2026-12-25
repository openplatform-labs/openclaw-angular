import { afterRenderEffect, computed, DestroyRef, untracked, type Signal } from "@angular/core";
import { createPendingSettingsTarget } from "@ui/lib/settings-target-arrival.ts";
import {
  findControlUiSetting,
  type ControlUiSettingId,
} from "@openclaw-src/shared/control-ui-settings/index.ts";
import { NavigationService } from "../routing/navigation.service";
import { adapterInjector, type AdapterOptions } from "./owner-context";

const TARGET_WAIT_MS = 10_000;

function decodeTarget(hash: string): string | null {
  try {
    return decodeURIComponent(hash.slice(1)) || null;
  } catch {
    return null;
  }
}

/** The settings row named by the URL hash. */
export function createSettingsTargetId(options?: AdapterOptions): Signal<string | null> {
  const navigation = adapterInjector(createSettingsTargetId, options).get(NavigationService);
  return computed(() => decodeTarget(navigation.location().hash));
}

/**
 * Scrolls to, opens and highlights the row in the URL hash, waiting for rows that render later.
 * Bind once per settings page to the element that contains the rows.
 */
export function createSettingsTargetArrival(
  host: () => HTMLElement | undefined,
  options?: AdapterOptions,
): void {
  const injector = adapterInjector(createSettingsTargetArrival, options);
  const navigation = injector.get(NavigationService);
  const root = computed(host);
  let binding: { root: HTMLElement; follow: (hash: string) => void; stop: () => void } | undefined;
  const bind = (element: HTMLElement) => {
    const pending = createPendingSettingsTarget(() => element);
    const observer = new MutationObserver(() => pending.commit());
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
      root: element,
      follow: (hash: string) => {
        observer.disconnect();
        clearTimeout(timer);
        const targetId = decodeTarget(hash);
        pending.request(targetId);
        if (targetId) {
          pending.commit();
          observer.observe(element, { childList: true, subtree: true, attributeFilter: ["id"] });
          timer = setTimeout(() => {
            observer.disconnect();
            pending.stopWaiting();
          }, TARGET_WAIT_MS);
        }
      },
      stop: () => {
        observer.disconnect();
        clearTimeout(timer);
        pending.dispose();
      },
    };
  };
  afterRenderEffect(
    {
      write: () => {
        const element = root();
        const { hash } = navigation.location();
        untracked(() => {
          if (binding?.root !== element) {
            binding?.stop();
            binding = element && bind(element);
          }
          binding?.follow(hash);
        });
      },
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => binding?.stop());
}

/** True when the URL points at a setting inside this disclosure, which should then be open. */
export function createSettingsTargetReveal(
  disclosure: ControlUiSettingId,
  options?: AdapterOptions,
): Signal<boolean> {
  const injector = adapterInjector(createSettingsTargetReveal, options);
  const target = createSettingsTargetId({ injector });
  return computed(() => {
    const id = target();
    for (let place = id ? findControlUiSetting(id) : undefined; place?.entry.within;) {
      if (place.entry.within === disclosure) {
        return true;
      }
      place = findControlUiSetting(place.entry.within);
    }
    return false;
  });
}
