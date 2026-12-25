import { booleanAttribute, Directive, ElementRef, inject, input } from "@angular/core";

/** The face of a person. The address is a data URL that `safePreviewImage` has let through. */
@Directive({
  selector: "img[appCardImage]",
  host: {
    class: "link-reader-hovercard__image",
    alt: "",
    decoding: "async",
    crossorigin: "anonymous",
    referrerpolicy: "no-referrer",
    "(error)": "failed()",
    "(load)": "loaded()",
  },
})
export class CardImage {
  /** There is a letter below it, for as long as the picture cannot be shown. */
  readonly keepFallback = input(false, { transform: booleanAttribute });

  private readonly image = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

  protected failed(): void {
    if (this.keepFallback()) {
      this.image.hidden = true;
    } else {
      this.image.remove();
    }
  }

  protected loaded(): void {
    if (this.keepFallback()) {
      this.image.hidden = false;
    }
  }
}
