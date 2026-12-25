import { signal, untracked } from "@angular/core";
import {
  isAgentDatabaseInspectionPendingError,
  resolveGatewayReadRetryDelayMs,
} from "@ui/lib/gateway-availability.ts";
import type { RoutePageStatus } from "./route-page";

/**
 * Loads a page again while the gateway still prepares the agent databases. The wait grows with
 * each attempt and starts over for another page.
 */
export class StartupRetry {
  readonly #active = signal(false);
  /** From the first failure until the page loads, fails otherwise, or is left. */
  readonly active = this.#active.asReadonly();
  readonly #reload: () => unknown;
  #owner: object | undefined;
  #attempt = 0;
  #timer: ReturnType<typeof globalThis.setTimeout> | undefined;

  constructor(reload: () => unknown) {
    this.#reload = reload;
  }

  /** `owner` identifies the page and its address. Without `enabled` nothing is retried. */
  update(owner: object | undefined, status: RoutePageStatus | undefined, enabled: boolean): void {
    if (owner !== this.#owner) {
      this.stop();
    }
    if (!enabled || !owner || !status) {
      this.stop();
      return;
    }
    if (status.kind === "pending") {
      this.#clearTimer();
      return;
    }
    if (status.kind !== "error" || !isAgentDatabaseInspectionPendingError(status.error)) {
      this.stop();
      return;
    }
    this.#owner = owner;
    this.#setActive(true);
    this.#timer ??= globalThis.setTimeout(
      () => {
        this.#timer = undefined;
        this.#reload();
      },
      resolveGatewayReadRetryDelayMs(status.error, this.#attempt++),
    );
  }

  stop(): void {
    this.#clearTimer();
    this.#owner = undefined;
    this.#attempt = 0;
    this.#setActive(false);
  }

  #clearTimer(): void {
    globalThis.clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #setActive(active: boolean): void {
    untracked(() => this.#active.set(active));
  }
}
