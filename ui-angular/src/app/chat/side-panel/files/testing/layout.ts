import { onTestFinished, vi } from "vitest";

/** Test support only. jsdom has no ResizeObserver, so the test reports sizes itself. */
export function stubResize() {
  const observers = new Set<{ targets: Set<Element>; callback: ResizeObserverCallback }>();
  class ResizeObserverStub implements ResizeObserver {
    private readonly entry: { targets: Set<Element>; callback: ResizeObserverCallback };
    constructor(callback: ResizeObserverCallback) {
      this.entry = { targets: new Set(), callback };
      observers.add(this.entry);
    }
    observe(target: Element) {
      this.entry.targets.add(target);
    }
    unobserve(target: Element) {
      this.entry.targets.delete(target);
    }
    disconnect() {
      this.entry.targets.clear();
    }
  }
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  onTestFinished(() => void vi.unstubAllGlobals());
  return (target: HTMLElement, width: number, height = 0) => {
    Object.defineProperty(target, "clientWidth", { configurable: true, value: width });
    for (const { targets, callback } of observers) {
      if (targets.has(target)) {
        const contentRect = new DOMRect(0, 0, width, height);
        // SAFETY: the code under test reads the target and its content box only.
        const entry = { target, contentRect } as unknown as ResizeObserverEntry;
        callback([entry], new ResizeObserverStub(() => {}));
      }
    }
  };
}
