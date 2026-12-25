import { DestroyRef, Directive, ElementRef, inject, input, type OnInit } from "@angular/core";
import { DETAIL_PANEL } from "./detail-context";

/** Hands its element to the detail panel: where the editor goes, or the search field. */
@Directive({ selector: "[appDetailElement]" })
export class DetailElementDirective implements OnInit {
  readonly name = input.required<"editorHost" | "searchInput">({ alias: "appDetailElement" });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly elements = inject(DETAIL_PANEL).elements;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const target = this.elements[this.name()];
    target.set(this.element);
    this.destroyRef.onDestroy(() =>
      target.update((element) => (element === this.element ? undefined : element)),
    );
  }
}
