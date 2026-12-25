// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/pagination/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSPagination from "@carbon/web-components/es/components/pagination/pagination.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: page-sizes-select. Events: cds-pagination-changed-current, cds-page-sizes-select-changed. */
@Directive({
  selector: "cds-pagination",
  host: {
    "(cds-pagination-changed-current)": "pageChange.emit(element.page)",
    "(cds-page-sizes-select-changed)":
      "pageChange.emit(element.page); pageSizeChange.emit(element.pageSize)",
  },
})
export class CdsPagination extends CarbonElement<CDSPagination> {
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();
  @Input() set backwardText(value: string) {
    this.set("backwardText", value);
  }
  @Input() set backwardTextTooltipPosition(value: "top" | "right" | "bottom" | "left") {
    this.set("backwardTextTooltipPosition", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set formatLabelText(value: unknown) {
    this.set("formatLabelText", value);
  }
  @Input() set formatStatusWithDeterminateTotal(value: unknown) {
    this.set("formatStatusWithDeterminateTotal", value);
  }
  @Input() set formatStatusWithIndeterminateTotal(value: unknown) {
    this.set("formatStatusWithIndeterminateTotal", value);
  }
  @Input() set formatSupplementalText(value: unknown) {
    this.set("formatSupplementalText", value);
  }
  @Input() set forwardText(value: string) {
    this.set("forwardText", value);
  }
  @Input() set forwardTextTooltipPosition(value: "top" | "right" | "bottom" | "left") {
    this.set("forwardTextTooltipPosition", value);
  }
  @Input({ transform: flag }) set isLastPage(value: boolean) {
    this.set("isLastPage", value);
  }
  @Input() set itemsPerPageText(value: string) {
    this.set("itemsPerPageText", value);
  }
  @Input() set page(value: number) {
    this.set("page", value);
  }
  @Input({ transform: flag }) set pageInputDisabled(value: boolean) {
    this.set("pageInputDisabled", value);
  }
  @Input() set pageSize(value: number) {
    this.set("pageSize", value);
  }
  @Input({ transform: flag }) set pageSizeInputDisabled(value: boolean) {
    this.set("pageSizeInputDisabled", value);
  }
  @Input() set pageSizeLabelText(value: string) {
    this.set("pageSizeLabelText", value);
  }
  @Input({ transform: flag }) set pagesUnknown(value: boolean) {
    this.set("pagesUnknown", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set start(value: number) {
    this.set("start", value);
  }
  @Input() set totalItems(value: number) {
    this.set("totalItems", value);
  }
  @Input() set totalPages(value: number) {
    this.set("totalPages", value);
  }
}

interface CdsPaginationDom extends CDSPagination {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-pagination": CdsPaginationDom;
  }
  interface HTMLElementEventMap {
    "cds-page-sizes-select-changed": CustomEvent<{ page: number; pageSize: number }>;
    "cds-pagination-changed-current": CustomEvent<{ page: number; pageSize: number }>;
  }
}
