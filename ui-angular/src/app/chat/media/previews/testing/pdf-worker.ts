import { vi } from "vitest";

/** Test support only. Follows the message protocol of public/pdf-preview-worker.js. */
export function stubPdfWorker() {
  const urls: string[] = [];
  const revoked: string[] = [];
  const workers: PdfWorker[] = [];
  class PdfWorker extends EventTarget {
    shown: string | undefined;
    constructor() {
      super();
      workers.push(this);
      this.answer({ type: "ready", acceptsPdfBlob: true });
    }
    postMessage(message: { type: string; generation?: number }) {
      if (message.type === "dispose") {
        if (this.shown) {
          revoked.push(this.shown);
        }
        this.answer({ type: "disposed" });
        return;
      }
      if (this.shown) {
        revoked.push(this.shown);
      }
      this.shown = `blob:${location.origin}/pdf-${urls.length + 1}`;
      urls.push(this.shown);
      this.answer({ type: "shown", generation: message.generation, url: this.shown });
    }
    terminate() {}
    private answer(data: unknown) {
      queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
    }
  }
  vi.stubGlobal("Worker", PdfWorker);
  return { urls, revoked, workers };
}
