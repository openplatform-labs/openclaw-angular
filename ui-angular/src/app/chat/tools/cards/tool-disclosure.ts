import { Directive, ElementRef, inject } from "@angular/core";

export function syncToolDisclosureOverflow(event: Event, content: Element | null): void {
  const disclosure = event.currentTarget;
  if (!(disclosure instanceof HTMLElement)) {
    return;
  }
  disclosure.classList.toggle(
    "chat-tool-disclosure--overflowing",
    Boolean(content && content.scrollWidth > content.clientWidth),
  );
}

/** Lets a row take the full width while the person points at it, when its text is cut off. */
@Directive({
  selector: "[appToolDisclosure]",
  host: { "(pointerenter)": "sync($event)", "(focusin)": "sync($event)" },
})
export class ToolDisclosure {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected sync(event: Event): void {
    syncToolDisclosureOverflow(event, this.host.querySelector(".chat-tool-disclosure__content"));
  }
}
