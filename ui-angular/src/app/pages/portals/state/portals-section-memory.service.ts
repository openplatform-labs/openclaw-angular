import { inject, Injectable } from "@angular/core";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import {
  forgetSectionLocation,
  rememberSectionLocation,
  sectionLocation,
} from "../../../core/navigation/section-navigation";

/** The portal address to return to when the section is opened without one. */
@Injectable({ providedIn: "root" })
export class PortalsSectionMemory {
  readonly #gateway = inject(APPLICATION_GATEWAY);

  search(): string | null {
    return sectionLocation(this.#gateway, "portals")?.options.search ?? null;
  }

  remember(search: string): void {
    rememberSectionLocation(this.#gateway, "portals", { route: "portals", options: { search } });
  }

  forget(): void {
    forgetSectionLocation("portals");
  }
}
