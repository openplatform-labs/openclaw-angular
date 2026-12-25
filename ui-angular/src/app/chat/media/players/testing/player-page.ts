import type { Type } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { vi } from "vitest";

/** Test support only. */
export type Mounted<C> = {
  readonly fixture: ComponentFixture<C>;
  readonly element: HTMLElement;
  set(inputs: Record<string, unknown>): void;
  /** Lets promises end and draws the result. */
  settle(): Promise<void>;
  remove(): void;
};

export function mountView<C>(type: Type<C>, inputs: Record<string, unknown>): Mounted<C> {
  const fixture = TestBed.createComponent(type);
  const element = fixture.nativeElement as HTMLElement;
  // The next component would take one with this id out of the page.
  element.removeAttribute("id");
  const apply = (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    TestBed.tick();
  };
  apply(inputs);
  return {
    fixture,
    element,
    set: apply,
    async settle() {
      for (let turn = 0; turn < 5; turn += 1) {
        await Promise.resolve();
      }
      TestBed.tick();
    },
    remove() {
      fixture.destroy();
      element.remove();
    },
  };
}

/** Plays without a browser that can: the element reports what a real one would. */
export function mockPlayback(
  media: HTMLMediaElement,
  options: { active?: boolean; events?: boolean; pauseEvent?: boolean } = {},
) {
  const { active = false, events = true, pauseEvent = events } = options;
  let paused = !active;
  Object.defineProperty(media, "paused", { configurable: true, get: () => paused });
  return {
    play: vi.spyOn(media, "play").mockImplementation(async () => {
      paused = false;
      if (events) {
        media.dispatchEvent(new Event("play"));
      }
    }),
    pause: vi.spyOn(media, "pause").mockImplementation(() => {
      paused = true;
      if (pauseEvent) {
        media.dispatchEvent(new Event("pause"));
      }
    }),
  };
}

export function setMediaNumber(
  media: HTMLMediaElement,
  property: "currentTime" | "duration",
  value: number,
): void {
  Object.defineProperty(media, property, { configurable: true, writable: true, value });
}

/** Reports a target only when the test says so. */
export function stubManualIntersectionObserver(
  onObserve: (target: Element, notify: (isIntersecting: boolean) => void) => void,
): void {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly targets = new Set<Element>();
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        this.targets.add(target);
        onObserve(target, (isIntersecting) => {
          if (this.targets.has(target)) {
            // SAFETY: the callbacks read only target and isIntersecting.
            this.callback(
              [{ target, isIntersecting } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
          }
        });
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        this.targets.clear();
      }
    },
  );
}
