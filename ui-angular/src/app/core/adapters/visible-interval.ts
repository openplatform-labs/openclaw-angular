import { listen } from "@ui/lib/reactive/listener.ts";

export function isDocumentVisible(): boolean {
  return document.visibilityState !== "hidden";
}

/** Ticks only while the document is visible, and once when it becomes visible again. */
export function startVisibleInterval(intervalMs: number, tick: () => void): () => void {
  let timer: ReturnType<typeof globalThis.setInterval> | undefined;
  const pause = () => {
    globalThis.clearInterval(timer);
    timer = undefined;
  };
  const resume = () => {
    if (timer !== undefined || !isDocumentVisible()) {
      return false;
    }
    timer = globalThis.setInterval(() => {
      if (isDocumentVisible()) {
        tick();
      }
    }, intervalMs);
    return true;
  };
  const stopVisibility = listen(document, "visibilitychange", () => {
    if (!isDocumentVisible()) {
      pause();
    } else if (resume()) {
      tick();
    }
  });
  resume();
  return () => {
    stopVisibility();
    pause();
  };
}
