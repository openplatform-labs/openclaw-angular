/** Returns false when it cannot leave the unknown address yet. */
export type NotFoundHandler = () => boolean | void;

/**
 * Asks once per unknown address whether the shell can open something better. The question waits for
 * a microtask, so that a navigation started in the meantime wins.
 */
export class NotFoundRecovery {
  #active = false;
  #declined = false;
  #ready = true;
  #generation = 0;

  update(options: {
    notFound: boolean;
    /** Whether the gateway can name the pages it adds. */
    ready: boolean;
    handler: () => NotFoundHandler | undefined;
  }): void {
    const becameReady = options.ready && !this.#ready;
    this.#ready = options.ready;
    if (!options.notFound || (becameReady && this.#declined)) {
      this.stop();
    }
    if (!options.notFound || this.#active) {
      return;
    }
    this.#active = true;
    const generation = ++this.#generation;
    queueMicrotask(() => {
      if (generation === this.#generation) {
        this.#declined = options.handler()?.() === false;
      }
    });
  }

  stop(): void {
    this.#generation += 1;
    this.#active = false;
    this.#declined = false;
  }
}
