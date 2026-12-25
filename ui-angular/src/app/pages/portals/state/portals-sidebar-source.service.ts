import { Injectable, signal } from "@angular/core";
import type { PortalsModel } from "./portals-model";

/** The open Portals page, for the sidebar list. Replaces ui/src/lib/portals-sidebar-source.ts. */
@Injectable({ providedIn: "root" })
export class PortalsSidebarSource {
  readonly #model = signal<PortalsModel | null>(null);
  readonly model = this.#model.asReadonly();

  register(model: PortalsModel): () => void {
    this.#model.set(model);
    return () => this.#model.update((current) => (current === model ? null : current));
  }
}
