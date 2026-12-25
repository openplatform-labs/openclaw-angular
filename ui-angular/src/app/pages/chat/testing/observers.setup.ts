/** Test support only. ui/src/test-helpers/dom.setup.ts reports every observed element as visible. */
class VisibleObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly scrollMargin = "0px";
  readonly thresholds = [0];
  private readonly targets = new Set<Element>();

  constructor(private readonly callback: IntersectionObserverCallback) {}

  observe(target: Element): void {
    this.targets.add(target);
    queueMicrotask(() => {
      if (!this.targets.has(target)) {
        return;
      }
      const bounds = target.getBoundingClientRect();
      const entry: IntersectionObserverEntry = {
        target,
        time: performance.now(),
        rootBounds: null,
        boundingClientRect: bounds,
        intersectionRect: bounds,
        intersectionRatio: 1,
        isIntersecting: true,
      };
      this.callback([entry], this);
    });
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

globalThis.IntersectionObserver ??= VisibleObserver;
