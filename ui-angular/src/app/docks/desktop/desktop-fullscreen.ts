import { DestroyRef, inject, signal } from "@angular/core";
import { t } from "@ui/i18n/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createOutcome, type DesktopOutcome } from "./desktop-outcome";

export type DesktopFullscreen = ReturnType<typeof createDesktopFullscreen>;

/** The panel over the whole screen. Replaces components/desktop-fullscreen.ts of ui/src. */
export function createDesktopFullscreen(document: Document, onChange: () => void) {
  const active = signal(false);
  const outcome = signal<DesktopOutcome | undefined>(undefined);
  let section: HTMLElement | undefined;
  let restoreFocus: HTMLButtonElement | undefined;

  const ownsFullscreen = () => Boolean(section && document.fullscreenElement === section);
  const supported = () =>
    document.fullscreenEnabled && typeof Element.prototype.requestFullscreen === "function";
  const failed = (error: unknown): never => {
    throw new Error(t("desktop.errors.fullscreenFailed", { error: formatUiError(error) }));
  };

  const stop = listen(document, "fullscreenchange", () => {
    const wasActive = active();
    const next = ownsFullscreen();
    active.set(next);
    onChange();
    if (wasActive && !next && restoreFocus) {
      const button = restoreFocus;
      restoreFocus = undefined;
      queueMicrotask(() => {
        if (button.isConnected) {
          button.focus();
        }
      });
    }
  });
  inject(DestroyRef).onDestroy(() => {
    stop();
    restoreFocus = undefined;
    if (ownsFullscreen()) {
      void document.exitFullscreen().catch(() => {});
    }
  });

  const change = async (button: HTMLButtonElement): Promise<void> => {
    if (ownsFullscreen()) {
      await document.exitFullscreen().catch(failed);
    } else if (!section || !supported()) {
      throw new Error(t("desktop.fullscreenUnavailable"));
    } else {
      restoreFocus = button;
      try {
        await section.requestFullscreen();
      } catch (error) {
        restoreFocus = undefined;
        failed(error);
      }
    }
  };

  return {
    active: active.asReadonly(),
    outcome: outcome.asReadonly(),
    ownsFullscreen,
    supported,
    /** The last element stays known after it is gone, so that it does not hold the screen. */
    sectionRef(element: HTMLElement | undefined): void {
      section = element ?? section;
    },
    /** The button gets the focus back when fullscreen mode ends. */
    toggle(button: HTMLButtonElement): Promise<void> {
      const result = change(button);
      outcome.set(createOutcome(result));
      return result;
    },
  };
}
