import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createFrameClock } from "@ui/test-helpers/animation-frame-clock.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { vi } from "vitest";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import type { ModalDialogElement } from "../modal-dialog.element";

/**
 * What dialogs and toasts need and jsdom lacks: showModal, popovers, touch and pointer events,
 * and animation frames that only pass when a test asks for them.
 */
export function installDialogDom() {
  prepareJsdomForCarbon();
  const restoreDialog = installDialogPolyfill();
  const clock = createFrameClock();
  Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
  Element.prototype.checkVisibility ??= () => true;
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", (query: string) => Object.assign(media, { media: query }));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    clock.request(callback),
  );
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => clock.cancel(frame));
  return {
    /** The answer to every media query. */
    setMedia(matches: boolean): void {
      media.matches = matches;
      media.dispatchEvent(Object.assign(new Event("change"), { matches }));
    },
    /** Lets opening and closing animations end. */
    async completeFrames(): Promise<void> {
      TestBed.inject(ApplicationRef).tick();
      clock.flush(0);
      await Promise.resolve();
      await Promise.resolve();
    },
    restore(): void {
      TestBed.resetTestingModule();
      restoreDialog();
      Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
      Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
      vi.unstubAllGlobals();
      document.body.replaceChildren();
    },
  };
}

export function nativeDialog(host: Element): HTMLDialogElement {
  const dialog = host.querySelector<HTMLDialogElement>(":scope > .oc-modal-dialog");
  if (!dialog) {
    throw new Error("The modal dialog has not rendered.");
  }
  return dialog;
}

/** The open dialogs of the page, from bottom to top. */
export function openModals(): ModalDialogElement[] {
  return [...(document.openClawModalLayers ?? [])] as ModalDialogElement[];
}

export function press(key: string, target: Element = document.activeElement ?? document.body) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

/** The Carbon or native button with this text. */
export function button(text: string, root: ParentNode = document): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>("cds-button, button")].find(
    (candidate) => candidate.textContent?.trim() === text,
  );
  if (!found) {
    throw new Error(`There is no button "${text}".`);
  }
  return found;
}
