import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injectable,
  input,
  type OnInit,
} from "@angular/core";

/** `row-only` takes the focus after its neighbour is gone, but is no stop for the Tab key. */
export type SidebarAttentionFocusKind = "control" | "row" | "row-only";

/** The parts of the inbox that take the focus, in the order of the page. */
@Injectable()
export class SidebarAttentionFocus {
  readonly #targets = new Map<HTMLElement, SidebarAttentionFocusKind>();
  readonly #root = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  add(element: HTMLElement, kind: SidebarAttentionFocusKind = "control"): () => void {
    this.#targets.set(element, kind);
    return () => void this.#targets.delete(element);
  }

  rows(): HTMLElement[] {
    return this.#ordered((kind) => kind !== "control");
  }

  controls(): HTMLElement[] {
    return this.#ordered((kind) => kind !== "row-only").filter((element) => {
      const closed = element.closest("details:not([open])");
      const inSummary =
        element.tagName === "SUMMARY" || Boolean(element.parentElement?.closest("summary"));
      return (
        !element.hasAttribute("disabled") && !element.closest("[hidden]") && (!closed || inSummary)
      );
    });
  }

  #ordered(includes: (kind: SidebarAttentionFocusKind) => boolean): HTMLElement[] {
    return [...this.#targets]
      .filter(
        ([element, kind]) =>
          includes(kind) &&
          element.isConnected &&
          this.#root.contains(element) &&
          !element.closest("[inert]"),
      )
      .map(([element]) => element)
      .toSorted((left, right) =>
        left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      );
  }
}

/**
 * Marks a control or a row of the inbox: `<button appSidebarAttentionFocus>`. Outside the inbox,
 * where nobody provides SidebarAttentionFocus, it does nothing.
 */
@Directive({ selector: "[appSidebarAttentionFocus]" })
export class SidebarAttentionFocusTarget implements OnInit {
  readonly appSidebarAttentionFocus = input<SidebarAttentionFocusKind | "">("");

  readonly #focus = inject(SidebarAttentionFocus, { optional: true });
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const remove = this.#focus?.add(this.#element, this.appSidebarAttentionFocus() || "control");
    if (remove) {
      this.#destroyRef.onDestroy(remove);
    }
  }
}
