import { DestroyRef, Directive, ElementRef, inject, input, type OnInit } from "@angular/core";
import type { ProjectBrowserFocus } from "@ui/pages/new-session/draft-place-browser.ts";

/** Tells the draft where the focus goes when the project picker shows another view. */
@Directive({ selector: "[appProjectFocus]" })
export class ProjectFocus implements OnInit {
  readonly kind = input.required<keyof ProjectBrowserFocus>({ alias: "appProjectFocus" });
  readonly registry = input<ProjectBrowserFocus>(undefined, { alias: "appProjectFocusIn" });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const kind = this.kind();
    const registry = this.registry();
    const { element } = this;
    const target = element.matches("input, button")
      ? element
      : element.querySelector<HTMLElement>("input");
    if (!registry || !target) {
      return;
    }
    registry[kind] = target;
    this.destroyRef.onDestroy(() => {
      if (registry[kind] === target) {
        delete registry[kind];
      }
    });
  }
}
