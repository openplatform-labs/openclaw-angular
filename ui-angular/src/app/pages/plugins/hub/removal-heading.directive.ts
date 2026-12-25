import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from "@angular/core";

/** The heading inside gets the focus after a plugin and its button are gone. */
@Directive({ selector: "[appRemovalHeading]" })
export class RemovalHeading {
  /** `page.registerRemovalHeading` */
  readonly register = input.required<(heading: HTMLHeadingElement) => () => void>({
    alias: "appRemovalHeading",
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const heading = element.querySelector("h1");
      if (heading) {
        destroyRef.onDestroy(this.register()(heading));
      }
    });
  }
}
