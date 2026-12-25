import { DestroyRef, Directive, ElementRef, inject, Injectable } from "@angular/core";
import { observeResize } from "@ui/lib/reactive/observers.ts";

/**
 * Lets a dialog grow and shrink with its content instead of jumping. Port of
 * ui/src/components/openclaw-id/owner-dialog-motion.ts. The dialog provides it and calls `start`
 * with its card. The parts that change marks `appMotionSection`.
 */
@Injectable()
export class OwnerDialogMotion {
  readonly #heights = new Map<HTMLElement, number | undefined>();
  readonly #moving = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  #card: HTMLElement | undefined;
  #finishCollapse: (() => void) | undefined;
  #stops: (() => void)[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.#stop());
  }

  start(card: HTMLElement): void {
    this.#card = card;
    this.#heights.set(card, undefined);
    this.#measure();
    const observer = new MutationObserver(() => this.#morph(card));
    observer.observe(card, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });
    this.#stops = [
      () => observer.disconnect(),
      observeResize([card], () => {
        if (this.#moving.size === 0) {
          this.#measure();
        }
      }),
    ];
  }

  section(element: HTMLElement): void {
    this.#heights.set(element, undefined);
  }

  /** Closes the rows before their data goes. Resolves when they have closed. */
  async collapse(rows: readonly HTMLElement[]): Promise<void> {
    const card = this.#card;
    if (!card || rows.length === 0 || this.#reduced()) {
      return;
    }
    for (const row of rows) {
      const { height } = row.getBoundingClientRect();
      this.#clear(row);
      this.#heights.delete(row);
      row.style.height = `${height}px`;
    }
    // The rows start from their height only after a layout with it.
    card.getBoundingClientRect();
    for (const row of rows) {
      row.dataset["gone"] = "";
      row.style.height = "0px";
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.#finishCollapse = undefined;
        resolve();
      }, 280);
      this.#finishCollapse = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    this.#heights.set(card, card.getBoundingClientRect().height);
  }

  #stop(): void {
    for (const stop of this.#stops.splice(0)) {
      stop();
    }
    this.#finishCollapse?.();
    for (const element of [...this.#moving.keys()]) {
      this.#clear(element);
    }
    this.#heights.clear();
  }

  #reduced(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  #measure(): void {
    for (const element of this.#heights.keys()) {
      this.#heights.set(element, element.getBoundingClientRect().height);
    }
  }

  #clear(element: HTMLElement): void {
    clearTimeout(this.#moving.get(element));
    this.#moving.delete(element);
    element.style.height = "";
    element.style.overflow = "";
    element.style.transition = "";
  }

  #morph(card: HTMLElement): void {
    const before = new Map<HTMLElement, number | undefined>();
    for (const [element, height] of this.#heights) {
      if (element.isConnected) {
        before.set(
          element,
          this.#moving.has(element) ? element.getBoundingClientRect().height : height,
        );
      } else {
        this.#clear(element);
        this.#heights.delete(element);
      }
    }
    for (const element of [...this.#moving.keys()]) {
      this.#clear(element);
    }
    this.#measure();
    if (this.#reduced()) {
      return;
    }
    const changed: [element: HTMLElement, height: number][] = [];
    for (const [element, height = 0] of this.#heights) {
      const previous = before.get(element) ?? height;
      if (Math.abs(height - previous) >= 1) {
        element.style.height = `${previous}px`;
        element.style.overflow = "hidden";
        changed.push([element, height]);
      }
    }
    card.getBoundingClientRect();
    for (const [element, height] of changed) {
      element.style.transition = "height .28s cubic-bezier(.2,.8,.2,1)";
      element.style.height = `${height}px`;
      this.#moving.set(
        element,
        setTimeout(() => this.#clear(element), 300),
      );
    }
  }
}

/** A part of the dialog whose height changes. */
@Directive({ selector: "[appMotionSection]" })
export class MotionSection {
  constructor() {
    inject(OwnerDialogMotion).section(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}
