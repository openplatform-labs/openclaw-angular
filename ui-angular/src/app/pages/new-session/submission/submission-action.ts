import { computed, signal, untracked, type Signal } from "@angular/core";
import type { SubmissionPresentation } from "@ui/pages/new-session/submission-action.ts";

export type { SubmissionPresentation };

export type PresentationAction = {
  /** The view of the current owner waits for an operation. */
  readonly saving: Signal<boolean>;
  /** Starts the operation and returns its promise unchanged. */
  submit<Pending extends Promise<void> | undefined>(operation: () => Pending): Pending;
};

/**
 * Shows an operation as running until it ends, or until its owner retires the view that started
 * it: another draft may be on screen by then, and must not look busy or show the old error.
 * `readOwner` has to track what the lifetime depends on.
 */
export function createPresentationAction<Owner>(
  readOwner: () => Owner,
  readLifetime: (owner: Owner) => Promise<void>,
  onError: (owner: Owner, error: unknown) => void,
): PresentationAction {
  type View = { readonly owner: Owner; readonly retired: Promise<void> };
  const running = signal<readonly View[]>([]);
  const isCurrent = (view: View) =>
    readOwner() === view.owner && readLifetime(view.owner) === view.retired;
  const saving = computed(() => running().some(isCurrent));

  const present = async (view: View, pending: Promise<void> | undefined) => {
    // The operation itself may retire the view before it first waits.
    await Promise.resolve();
    const shown = untracked(() => isCurrent(view));
    if (shown) {
      running.update((views) => [...views, view]);
    }
    try {
      await Promise.race([pending, view.retired]);
    } catch (error) {
      if (untracked(() => isCurrent(view))) {
        onError(view.owner, error);
      }
    } finally {
      if (shown) {
        running.update((views) => views.filter((entry) => entry !== view));
      }
    }
  };

  return {
    saving,
    submit: (operation) => {
      const owner = untracked(readOwner);
      const view = { owner, retired: readLifetime(owner) };
      const pending = operation();
      void present(view, pending);
      return pending;
    },
  };
}
