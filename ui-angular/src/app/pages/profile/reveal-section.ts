import { afterRenderEffect, DestroyRef, inject, type Signal } from "@angular/core";

/**
 * Scrolls to the section that the address names, also when the page shows it much later. The
 * shell looks for it as well, but it gives up after a while and does not know that a section is hidden.
 */
export function revealSection(host: HTMLElement, id: Signal<string | null>): void {
  let latest: string | null = null;
  let waiting = false;
  const reveal = () => {
    const section = latest && host.ownerDocument.getElementById(latest);
    if (!waiting || !section || !host.contains(section) || section.closest("[hidden]")) return;
    waiting = false;
    observer.disconnect();
    section.scrollIntoView({ block: "start" });
  };
  const observer = new MutationObserver(reveal);
  afterRenderEffect({
    write: () => {
      const next = id();
      if (next === null || next === latest) return;
      latest = next;
      waiting = true;
      observer.observe(host, { childList: true, subtree: true, attributeFilter: ["hidden"] });
      reveal();
    },
  });
  inject(DestroyRef).onDestroy(() => observer.disconnect());
}
