import { DestroyRef, inject, signal } from "@angular/core";
import { t } from "@ui/i18n/index.ts";
import { registerDesktopEnglish } from "@ui/i18n/locales/en-desktop.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createOutcome, type DesktopOutcome } from "./desktop-outcome";

registerDesktopEnglish();

type PictureInPictureWindow = Window & {
  documentPictureInPicture?: {
    requestWindow(options: { width: number; height: number }): Promise<Window>;
  };
};

export type DesktopPictureInPicture = ReturnType<typeof createDesktopPictureInPicture>;

/**
 * Shows a copy of the screen in a small window of its own, without control. Replaces
 * desktop-picture-in-picture.ts of ui/src.
 */
export function createDesktopPictureInPicture(
  host: Pick<HTMLElement, "ownerDocument" | "isConnected">,
  readSource: () => HTMLCanvasElement | null,
) {
  const active = signal(false);
  const opening = signal(false);
  const outcome = signal<DesktopOutcome | undefined>(undefined);
  let activePopup: Window | null = null;
  let pending: { cancelled: boolean } | undefined;
  let stopMirror: (() => void) | null = null;

  const opener = (): PictureInPictureWindow | null => host.ownerDocument.defaultView;
  const supported = () =>
    opener()?.isSecureContext === true &&
    typeof opener()?.documentPictureInPicture?.requestWindow === "function";
  const release = () => {
    stopMirror?.();
    stopMirror = null;
    const popup = activePopup;
    activePopup = null;
    popup?.close();
  };
  const close = () => {
    if (pending) {
      pending.cancelled = true;
    }
    release();
    active.set(false);
    outcome.set(undefined);
  };
  inject(DestroyRef).onDestroy(() => {
    pending = undefined;
    release();
  });

  const open = async (): Promise<void> => {
    if (activePopup) {
      close();
      return;
    }
    const window = opener();
    const api = window?.documentPictureInPicture;
    const source = readSource();
    if (pending || !window?.isSecureContext || !api || !source || !host.isConnected) {
      return;
    }
    const request = { cancelled: false };
    pending = request;
    opening.set(true);
    let popup: Window | null = null;
    try {
      popup = await api.requestWindow({ width: 640, height: 400 });
      if (
        popup.closed ||
        pending !== request ||
        request.cancelled ||
        !host.isConnected ||
        readSource() !== source
      ) {
        popup.close();
        return;
      }
      activePopup = popup;
      startMirror(popup, source);
    } catch {
      popup?.close();
      if (pending === request && !request.cancelled) {
        release();
        throw new Error(t("desktop.errors.pictureInPictureFailed"));
      }
    } finally {
      opening.set(false);
      if (pending === request) {
        pending = undefined;
        active.set(activePopup !== null);
      }
    }
  };

  const startMirror = (popup: Window, source: HTMLCanvasElement) => {
    const doc = popup.document;
    doc.title = t("desktop.pictureInPictureTitle");
    doc.documentElement.lang = host.ownerDocument.documentElement.lang;
    const canvas = doc.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", t("desktop.pictureInPictureTitle"));
    canvas.style.cssText =
      "display:block;width:100%;height:100%;object-fit:contain;pointer-events:none";
    doc.body.style.cssText =
      "margin:0;height:100vh;background:var(--bg);color:var(--text);overflow:hidden";
    doc.body.replaceChildren(canvas);
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Picture-in-Picture canvas is unavailable");
    }
    const openerRoot = host.ownerDocument.documentElement;
    const syncTheme = () => {
      const style = getComputedStyle(openerRoot);
      doc.documentElement.style.setProperty("--bg", style.getPropertyValue("--bg"));
      doc.documentElement.style.setProperty("--text", style.getPropertyValue("--text"));
      doc.documentElement.style.colorScheme = style.colorScheme;
    };
    syncTheme();
    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(openerRoot, {
      attributes: true,
      attributeFilter: ["data-theme", "data-theme-mode", "style"],
    });
    let frame = 0;
    let lastPaint = -Infinity;
    const stopClose = listen(
      popup,
      "pagehide",
      () => {
        if (activePopup === popup) {
          close();
        }
      },
      { once: true },
    );
    stopMirror = () => {
      themeObserver.disconnect();
      popup.cancelAnimationFrame(frame);
      stopClose();
      canvas.remove();
    };
    const paint = (now: number) => {
      if (activePopup !== popup) {
        return;
      }
      if (popup.closed || readSource() !== source || !source.isConnected) {
        close();
        return;
      }
      try {
        if (now - lastPaint >= 1000 / 30 && source.width > 0 && source.height > 0) {
          const scale = Math.min(
            1,
            (popup.innerWidth * popup.devicePixelRatio) / source.width,
            (popup.innerHeight * popup.devicePixelRatio) / source.height,
          );
          const width = Math.max(1, Math.round(source.width * scale));
          const height = Math.max(1, Math.round(source.height * scale));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          context.drawImage(source, 0, 0, width, height);
          lastPaint = now;
        }
        frame = popup.requestAnimationFrame(paint);
      } catch {
        close();
        outcome.set(
          createOutcome(Promise.reject(new Error(t("desktop.errors.pictureInPictureFailed")))),
        );
      }
    };
    frame = popup.requestAnimationFrame(paint);
  };

  return {
    feedback: () => (opening() ? { pending: true } : { active: active() }),
    outcome: outcome.asReadonly(),
    supported,
    close,
    toggle(): Promise<void> | undefined {
      if (pending) {
        return undefined;
      }
      const result = open();
      outcome.set(createOutcome(result));
      return result;
    },
  };
}
