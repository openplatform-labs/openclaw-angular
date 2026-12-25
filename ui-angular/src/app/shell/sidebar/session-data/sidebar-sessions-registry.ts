import { Injectable, signal } from "@angular/core";
import type { SidebarOwner } from "./sidebar-owner";

/**
 * The sidebar on screen, for the shell and the chat page: closing its menus, showing a session
 * that was just created, or finding the row of a hover card.
 */
@Injectable({ providedIn: "root" })
export class SidebarSessionsRegistry {
  readonly #owner = signal<SidebarOwner | null>(null);
  readonly owner = this.#owner.asReadonly();

  register(owner: SidebarOwner): () => void {
    this.#owner.set(owner);
    return () => this.#owner.update((current) => (current === owner ? null : current));
  }
}
