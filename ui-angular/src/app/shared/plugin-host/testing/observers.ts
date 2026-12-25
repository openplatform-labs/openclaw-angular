import { vi } from "vitest";
import { flush } from "../../../chat/tools/cards/testing/settle";

/** jsdom has no layout. The test says what is near the screen, and how high an element is. */
export function stubObservers() {
  type Deliver = (entries: never[], observer: never) => void;
  const targets = { near: new Map<Element, Deliver>(), size: new Map<Element, Deliver>() };
  const observer = (known: Map<Element, Deliver>) =>
    class {
      constructor(private readonly deliver: Deliver) {}
      observe(element: Element): void {
        known.set(element, this.deliver);
      }
      unobserve(element: Element): void {
        known.delete(element);
      }
      disconnect(): void {}
    };
  vi.stubGlobal("IntersectionObserver", observer(targets.near));
  vi.stubGlobal("ResizeObserver", observer(targets.size));
  const publish = (known: Map<Element, Deliver>, element: Element, entries: object[]) => {
    known.get(element)?.(
      entries.map((entry) => ({ target: element, ...entry })) as never,
      null as never,
    );
    flush();
  };
  return {
    observed: (element: Element) => targets.near.has(element),
    near: (element: Element, ...states: boolean[]) =>
      publish(
        targets.near,
        element,
        states.map((isIntersecting) => ({ isIntersecting })),
      ),
    height: (element: Element, height: number) =>
      publish(targets.size, element, [{ contentRect: { height } }]),
  };
}
