import type { ReleaseView } from "./markdown-views";

/**
 * Keeps one view mounted while the element is in the document. Moving the element within a task
 * keeps the view.
 */
export abstract class MarkdownViewElement extends HTMLElement {
  #release: ReleaseView | undefined;
  #stay: object | undefined;

  /** Loads and mounts the view. Must not touch the element once isCurrent() is false. */
  protected abstract mountView(isCurrent: () => boolean): Promise<ReleaseView | undefined>;

  connectedCallback(): void {
    if (this.#stay) {
      return;
    }
    const stay = (this.#stay = {});
    const isCurrent = () => this.#stay === stay;
    void this.mountView(isCurrent).then((release) => {
      if (isCurrent()) {
        this.#release = release;
      } else {
        release?.();
      }
    }, reportError);
  }

  /** Tries again after mountView() returned nothing. */
  protected remountView(): void {
    if (this.#stay) {
      this.#stay = undefined;
      this.connectedCallback();
    }
  }

  disconnectedCallback(): void {
    queueMicrotask(() => {
      if (!this.isConnected) {
        const release = this.#release;
        this.#release = undefined;
        this.#stay = undefined;
        release?.();
      }
    });
  }
}
