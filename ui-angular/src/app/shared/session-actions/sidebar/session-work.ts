import { signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { fetchSessionMenuWork } from "@ui/components/session-menu-work.ts";
import type { SessionMenuWork } from "../menu/session-menu.types";

/**
 * The folder of the open session on this computer. A new connection asks again. The
 * `createSessionMenuWork` of ui/src does the same, but takes the whole owner of the Solid menus.
 */
export class SessionWork {
  readonly #value = signal<SessionMenuWork | null>(null);
  #stopGateway: (() => void) | undefined;
  #generation = 0;

  readonly value = this.#value.asReadonly();

  load(readContext: () => ApplicationContext, session: SidebarRecentSession): void {
    this.release();
    const generation = this.#generation;
    this.#value.set(null);
    const { gateway } = readContext();
    if (!session.worktreeId || session.execNode) {
      return;
    }
    const { snapshot } = gateway;
    const client = snapshot.phase === "connected" ? snapshot.client : null;
    this.#stopGateway = gateway.subscribe((next) => {
      if (next.phase === "connected" && next.client !== client) {
        this.load(readContext, session);
      }
    });
    if (!client) {
      return;
    }
    void fetchSessionMenuWork({ client, worktreeId: session.worktreeId }).then((work) => {
      if (
        generation === this.#generation &&
        readContext().gateway === gateway &&
        gateway.snapshot.client === client
      ) {
        this.#value.set(work);
      }
    });
  }

  /** Forgets a pending answer, but keeps the value. */
  release(): void {
    this.#generation += 1;
    this.#stopGateway?.();
    this.#stopGateway = undefined;
  }

  clear(): void {
    this.release();
    this.#value.set(null);
  }
}
