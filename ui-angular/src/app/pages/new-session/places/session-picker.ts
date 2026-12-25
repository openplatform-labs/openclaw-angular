import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import {
  isStaleChunkImportError,
  retryStaleChunkReloadWhenReachable,
} from "@ui/app/stale-chunk-reload.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { createPickerNavigation, type PickerNavigation } from "./picker-navigation";

export type SessionPickerKind = "where" | "project" | "checkout";

export type SessionPicker = {
  readonly triggerId: string;
  readonly popoverId: string;
  /** Null for the checkout picker, which has ordinary fields. */
  readonly navigation: PickerNavigation | null;
  readonly open: Signal<boolean>;
  readonly disabled: Signal<boolean>;
  openChanged(open: boolean): void;
  /** After the closing animation. Gives the focus back unless the user moved it elsewhere. */
  afterHide(surface: HTMLElement, trigger: HTMLElement): void;
  /** The code of the contents could not be loaded, or they failed to render. */
  readonly failure: Signal<{ readonly error: unknown; readonly stale: boolean } | null>;
  fail(error: unknown): void;
  /** Shows the contents again. After an update of the server it reloads the page instead. */
  retry(): Promise<void>;
};

/** State of one picker under the composer. Call it in an injection context. */
export function createSessionPicker(options: {
  readonly kind: SessionPickerKind;
  readonly params: () => NewSessionPlaceControlsOptions;
}): SessionPicker {
  const { kind } = options;
  const params = computed(options.params, { equal: () => false });
  const navigation = kind === "checkout" ? null : createPickerNavigation();
  const browser = () => untracked(params).place.browser;
  const open = computed(() => params().place.browser.popoverOpen(kind));
  const failure = signal<{ readonly error: unknown; readonly stale: boolean } | null>(null);
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
  });
  const isShown = () => !destroyed && browser().popoverOpen(kind);

  return {
    triggerId: `new-session-${kind}-trigger`,
    popoverId: `new-session-${kind}-popover`,
    navigation,
    open,
    disabled: computed(() => {
      const { submitting, pendingPlacement, place } = params();
      return (
        submitting || pendingPlacement || (kind === "where" && place.suggestedCloudProfile.pending)
      );
    }),
    openChanged(next) {
      const callbacks = browser().popoverCallbacks(kind);
      if (next) {
        callbacks.onPopoverShow();
      } else {
        navigation?.clear();
        callbacks.onPopoverHide();
      }
    },
    afterHide(surface, trigger) {
      const { activeElement, body } = surface.ownerDocument;
      if (!activeElement || activeElement === body || surface.contains(activeElement)) {
        trigger.focus();
      }
      browser().popoverCallbacks(kind).onPopoverAfterHide();
    },
    failure: failure.asReadonly(),
    fail: (error) => failure.set({ error, stale: isStaleChunkImportError(error) }),
    async retry() {
      const failed = untracked(failure);
      if (!failed) {
        return;
      }
      const reloading =
        failed.stale && (await retryStaleChunkReloadWhenReachable({ canReload: isShown }));
      if (!reloading && isShown() && untracked(failure) === failed) {
        failure.set(null);
      }
    },
  };
}
