import { createComponent, EnvironmentInjector, inject, Injectable, type Type } from "@angular/core";

@Injectable({ providedIn: "root" })
class PageStyles {
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly added = new Set<Type<unknown>>();

  add(styles: Type<unknown>): void {
    if (!this.added.has(styles)) {
      this.added.add(styles);
      createComponent(styles, { environmentInjector: this.environmentInjector });
    }
  }
}

/**
 * Adds a stylesheet that several components share to the page: an empty component without
 * encapsulation. It is added once and stays for the next session. Needs an injection context.
 */
export function usePageStyles(styles: Type<unknown>): void {
  inject(PageStyles).add(styles);
}
