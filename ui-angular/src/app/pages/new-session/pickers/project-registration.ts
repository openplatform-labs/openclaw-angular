import { signal, untracked, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { BrowserProjectRegistration } from "@ui/pages/new-session/draft-place-browser.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";

/** Saves the folder in the browser as a project. Another draft or connection ends the wait. */
export function createProjectRegistration(readParams: () => NewSessionPlaceControlsOptions): {
  readonly saving: Signal<boolean>;
  register(path: string): Promise<void>;
} {
  const saving = signal(false);
  let latest: object | undefined;

  return {
    saving: saving.asReadonly(),
    async register(path) {
      const { gateway, place } = untracked(readParams);
      const { browser } = place;
      const epoch = gateway.connectionEpoch;
      let receipt: BrowserProjectRegistration | undefined;
      const pending = browser.registerBrowserProject(path, (started) => {
        receipt = started;
      });
      if (!receipt) {
        return pending;
      }
      const started: BrowserProjectRegistration = receipt;
      const request = {};
      const isCurrent = () => {
        const params = untracked(readParams);
        return (
          params.place.browser === browser &&
          params.gateway.connectionEpoch === epoch &&
          started.isCurrent()
        );
      };
      latest = request;
      saving.set(isCurrent());
      try {
        await Promise.race([pending, started.retired]);
      } catch (error) {
        if (isCurrent()) {
          browser.browser.error = formatUiError(error);
          untracked(readParams).onChange();
        }
      } finally {
        if (latest === request) {
          saving.set(false);
        }
      }
    },
  };
}
