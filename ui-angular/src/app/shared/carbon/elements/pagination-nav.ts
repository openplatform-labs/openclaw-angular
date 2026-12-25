// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/pagination-nav/index.js";
import { Directive, Input } from "@angular/core";
import type CDSPaginationNav from "@carbon/web-components/es/components/pagination-nav/pagination-nav.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-page-changed. */
@Directive({
  selector: "cds-pagination-nav",
})
export class CdsPaginationNav extends CarbonElement<CDSPaginationNav> {
  @Input({ transform: flag }) set disableOverflow(value: boolean) {
    this.set("disableOverflow", value);
  }
  @Input() set itemsShown(value: number) {
    this.set("itemsShown", value);
  }
  @Input({ transform: flag }) set loop(value: boolean) {
    this.set("loop", value);
  }
  @Input() set page(value: number) {
    this.set("page", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set tooltipAlignment(value: "start" | "center" | "end") {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipPosition(value: "top" | "right" | "bottom" | "left") {
    this.set("tooltipPosition", value);
  }
  @Input() set totalItems(value: number) {
    this.set("totalItems", value);
  }
  @Input() set translateWithId(
    value: (
      messageId:
        | "carbon.pagination-nav.next"
        | "carbon.pagination-nav.previous"
        | "carbon.pagination-nav.item"
        | "carbon.pagination-nav.active"
        | "carbon.pagination-nav.of",
    ) => string,
  ) {
    this.set("translateWithId", value);
  }
}

interface CdsPaginationNavDom extends CDSPaginationNav {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-pagination-nav": CdsPaginationNavDom;
  }
  interface HTMLElementEventMap {
    "cds-page-changed": CustomEvent<unknown>;
  }
}
