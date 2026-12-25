import { computed, signal, untracked, type Signal } from "@angular/core";
import type { SuggestedProfileAdoption } from "@ui/pages/new-session/draft-suggested-cloud-profile.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";

type Place = NewSessionPlaceControlsOptions["place"];

/** Adds the cloud profile that the Gateway suggests, and keeps the picker locked meanwhile. */
export function createSuggestedAdoption(readPlace: () => Place): {
  readonly saving: Signal<boolean>;
  adopt(): void;
} {
  const running = signal<readonly SuggestedProfileAdoption[]>([]);

  const present = async (request: SuggestedProfileAdoption) => {
    await Promise.resolve();
    if (request.isCurrent()) {
      running.update((requests) => [...requests, request]);
    }
    try {
      await Promise.race([request.completion, request.retired]);
    } catch (error) {
      request.reportError(error);
    } finally {
      running.update((requests) => requests.filter((entry) => entry !== request));
    }
  };

  return {
    saving: computed(() => running().length > 0),
    adopt() {
      void untracked(readPlace).suggestedCloudProfile.adopt((request) => void present(request));
    },
  };
}
