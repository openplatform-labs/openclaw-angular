import type { ComponentRef } from "@angular/core";
import type { CanvasWidgetElement, CanvasWidgetView } from "./canvas-widget-view";

const PARKED_MS = 1_000;

export type CanvasWidgetHandle = {
  readonly view: ComponentRef<CanvasWidgetView>;
  readonly element: CanvasWidgetElement;
  /** The element that moves: the widget, or what lies around it. */
  readonly surface: HTMLElement;
};

export type ParkedWidget = CanvasWidgetHandle & {
  readonly container: HTMLDivElement;
  readonly timer: ReturnType<typeof setTimeout>;
};

/**
 * Widgets that left the page a moment ago. A message often comes back at once in another row, and
 * then its widget goes on where it was: a frame that moves with `moveBefore` does not load again.
 */
const parkedWidgets = new Map<string, ParkedWidget>();
let parkingRoot: HTMLDivElement | undefined;

export const canMoveWidgets = (): boolean => typeof Element.prototype.moveBefore === "function";

export const parkedWidget = (key: string): ParkedWidget | undefined => parkedWidgets.get(key);

function release(key: string, parked: ParkedWidget): void {
  clearTimeout(parked.timer);
  parkedWidgets.delete(key);
  parked.container.remove();
  if (!parkingRoot?.childElementCount) {
    parkingRoot?.remove();
    parkingRoot = undefined;
  }
}

/** Moves a parked widget to `target` and hands it over. */
export function takeParkedWidget(key: string, parked: ParkedWidget, target: Element): void {
  target.moveBefore(parked.surface, null);
  release(key, parked);
}

/** Keeps a widget that is still on the page for a moment, in its present size. */
export function parkWidget(key: string, handle: CanvasWidgetHandle, fallback: Element): void {
  const older = parkedWidgets.get(key);
  if (older) {
    release(key, older);
    older.view.destroy();
  }
  const { element, surface, view } = handle;
  if (!parkingRoot) {
    parkingRoot = document.createElement("div");
    parkingRoot.inert = true;
    parkingRoot.setAttribute("aria-hidden", "true");
    parkingRoot.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none";
    document.body.append(parkingRoot);
  }
  const box =
    element.previewFrameSize ?? (element.previewFrame ?? fallback).getBoundingClientRect();
  const container = document.createElement("div");
  container.style.width = `${box.width}px`;
  container.style.height = `${box.height}px`;
  parkingRoot.append(container);
  view.setInput("presentationActive", false);
  container.moveBefore(surface, null);
  const parked: ParkedWidget = {
    ...handle,
    container,
    timer: setTimeout(() => {
      release(key, parked);
      view.destroy();
    }, PARKED_MS),
  };
  parkedWidgets.set(key, parked);
}
