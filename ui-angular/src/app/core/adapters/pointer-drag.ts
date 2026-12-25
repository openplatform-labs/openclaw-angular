import { DestroyRef, inject } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";

export type PointerDragHandlers = {
  move: (event: PointerEvent) => void;
  end: (event: PointerEvent) => void;
  /** The drag ended without a drop, for example with Escape or because the page closed. */
  cancel: () => void;
};

export type PointerDrag = {
  /** Returns false while another drag runs, or after the owner was destroyed. */
  start: (event: PointerEvent, target: HTMLElement, handlers: PointerDragHandlers) => boolean;
  cancel: () => void;
};

/** One drag at a time. Ends with its owner, so call it in an injection context. */
export function createPointerDrag(options: { cancelOnEscape?: boolean } = {}): PointerDrag {
  let finish: ((event?: PointerEvent) => void) | null = null;
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    finish?.();
  });
  return {
    cancel: () => finish?.(),
    start({ pointerId }, target, handlers) {
      const document = target.ownerDocument;
      const view = document.defaultView;
      if (destroyed || finish || !view) {
        return false;
      }
      try {
        target.setPointerCapture(pointerId);
      } catch (error) {
        // The pointer is already up.
        if (!(error instanceof DOMException) || error.name !== "NotFoundError") {
          throw error;
        }
      }
      const stops: (() => void)[] = [];
      const end = (event?: PointerEvent) => {
        if (finish !== end) {
          return;
        }
        finish = null;
        stops.forEach((stop) => stop());
        if (target.hasPointerCapture(pointerId)) {
          target.releasePointerCapture(pointerId);
        }
        if (event) {
          handlers.end(event);
        } else {
          handlers.cancel();
        }
      };
      finish = end;
      const own = (run: (event: PointerEvent) => void) => (event: PointerEvent) => {
        if (event.pointerId === pointerId) {
          run(event);
        }
      };
      stops.push(
        listen(view, "pointermove", own(handlers.move)),
        listen(view, "pointerup", own(end)),
        listen(
          view,
          "pointercancel",
          own(() => end()),
        ),
        listen(
          target,
          "lostpointercapture",
          own(() => end()),
        ),
        listen(view, "blur", () => end()),
      );
      if (options.cancelOnEscape) {
        const onKey = (event: KeyboardEvent) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            end();
          }
        };
        stops.push(listen(document, "keydown", onKey, true));
      }
      return true;
    },
  };
}
