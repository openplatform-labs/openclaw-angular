import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  untracked,
} from "@angular/core";
import { observeIntersection } from "../../core/adapters/observers";

/**
 * Asks for the next page of a catalog shortly before the end of the list scrolls into view, once for
 * each value of `page`:
 *
 *     <app-catalog-page-sentinel
 *       [page]="cursor()" [initialCount]="entries().length" (loadMore)="loadMore()" />
 *
 * `initialCount` is for a list with `--catalog-row-columns: 2`: an odd number of entries leaves a
 * hole in its last row, so the next page is wanted at once.
 */
@Component({
  selector: "app-catalog-page-sentinel",
  template: "",
  host: { "aria-hidden": "true" },
  styles: `
    :host {
      display: block;
      height: 1px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPageSentinel {
  /** What the next page is asked for with, for example its cursor. */
  readonly page = input.required<unknown>();
  readonly initialCount = input<number>();
  readonly loadMore = output();

  private readonly edge = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect((onCleanup) => {
      this.page();
      onCleanup(untracked(() => this.watch()));
    });
  }

  private watch(): () => void {
    const { edge } = this;
    const columns = getComputedStyle(edge).getPropertyValue("--catalog-row-columns").trim();
    if ((this.initialCount() ?? 0) % 2 === 1 && columns === "2") {
      this.loadMore.emit();
      return () => undefined;
    }
    let requested = false;
    return observeIntersection(
      [edge],
      (entries) => {
        if (!requested && entries.some((entry) => entry.isIntersecting)) {
          requested = true;
          this.loadMore.emit();
        }
      },
      { root: edge.closest(".content"), rootMargin: "0px 0px 320px" },
    );
  }
}
