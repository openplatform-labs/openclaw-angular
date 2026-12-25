import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from "@angular/core";
import type { CatalogWindow } from "./catalog-window";

/** Reports the size of one card to the grid around it. */
@Directive({ selector: "[appCatalogMeasure]" })
export class CatalogMeasure {
  readonly id = input.required<string>({ alias: "appCatalogMeasure" });
  readonly window = input.required<Pick<CatalogWindow<unknown>, "measure">>({
    alias: "appCatalogMeasureIn",
  });

  constructor() {
    const item = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const content = item.querySelector<HTMLElement>(".plugin-catalog-card__content");
      if (content) {
        destroyRef.onDestroy(this.window().measure(this.id(), content));
      }
    });
  }
}
