import { observeResize } from "../../../core/adapters/observers";
import type { PluginsPageModel } from "../state/plugins-page-state";

/**
 * The place in the catalog where a plugin was opened. Coming back to the same list scrolls there,
 * as soon as the list is long enough again.
 */
export class CatalogReturn {
  readonly #page: PluginsPageModel;
  #position: { top: number; selection: string } | undefined;

  constructor(page: PluginsPageModel) {
    this.#page = page;
  }

  /** Call it before the plugin opens. */
  remember(panel: HTMLElement): void {
    const top = panel.closest(".content")?.scrollTop;
    this.#position = top ? { top, selection: this.#selection() } : undefined;
  }

  /** Call it when the catalog is on the screen again. The returned function gives up. */
  restore(panel: HTMLElement): () => void {
    const saved = this.#position;
    this.#position = undefined;
    const viewport = panel.closest(".content");
    if (!saved || !viewport) {
      return () => undefined;
    }
    const stop = observeResize([panel], () => {
      if (saved.selection !== this.#selection()) {
        stop();
      } else if (viewport.scrollHeight - viewport.clientHeight >= saved.top) {
        viewport.scrollTop = saved.top;
        stop();
      }
    });
    return stop;
  }

  #selection(): string {
    const { capabilities, category, intent, query } = this.#page.discovery.read();
    return JSON.stringify([this.#page.gateway.epoch, intent, category, capabilities, query]);
  }
}
