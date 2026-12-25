import type { SessionBackgroundLayoutTarget } from "./session-background-layout";

/** Ends the fade of a background in the middle of the composer, wherever that is. */
export function createBackgroundFadeLayout(host: HTMLElement) {
  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
  let observed: readonly Element[] = [];
  let registered: readonly SessionBackgroundLayoutTarget[] = [];

  function findTarget(kind: SessionBackgroundLayoutTarget["kind"]): HTMLElement | undefined {
    let first: HTMLElement | undefined;
    for (const { kind: candidate, element } of registered) {
      if (candidate !== kind || !host.parentElement?.contains(element)) {
        continue;
      }
      if (!first || first.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING) {
        first = element;
      }
    }
    return first;
  }

  function measure(): void {
    const origin = host.getBoundingClientRect();
    const box = findTarget("composer")?.getBoundingClientRect();
    const scroll = findTarget("scroll")?.scrollTop ?? 0;
    const end = box
      ? Math.max(0, box.top - origin.top + scroll + box.height / 2)
      : origin.height * 0.55;
    const value = `${Math.round(end)}px`;
    if (host.style.getPropertyValue("--session-background-fade-end") !== value) {
      host.style.setProperty("--session-background-fade-end", value);
    }
  }

  function disconnect(): void {
    observer?.disconnect();
    observed = [];
  }

  return {
    disconnect,
    update(enabled: boolean, targets: readonly SessionBackgroundLayoutTarget[] = []): void {
      registered = targets;
      if (!enabled) {
        disconnect();
        return;
      }
      const next = [host.parentElement, findTarget("composer"), findTarget("welcome")].filter(
        (element) => element instanceof HTMLElement,
      );
      if (
        next.length !== observed.length ||
        next.some((element, index) => element !== observed[index])
      ) {
        disconnect();
        observed = next;
        next.forEach((element) => observer?.observe(element));
      }
      measure();
    },
  };
}
