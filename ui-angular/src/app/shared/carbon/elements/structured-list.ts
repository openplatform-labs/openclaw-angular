// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/structured-list/index.js";
import { Directive, Input } from "@angular/core";
import type CDSStructuredList from "@carbon/web-components/es/components/structured-list/structured-list.js";
import type CDSStructuredListBody from "@carbon/web-components/es/components/structured-list/structured-list-body.js";
import type CDSStructuredListCell from "@carbon/web-components/es/components/structured-list/structured-list-cell.js";
import type CDSStructuredListHeader from "@carbon/web-components/es/components/structured-list/structured-list-head.js";
import type CDSStructuredListHeaderCell from "@carbon/web-components/es/components/structured-list/structured-list-header-cell.js";
import type CDSStructuredListHeaderCellSkeleton from "@carbon/web-components/es/components/structured-list/structured-list-header-cell-skeleton.js";
import type CDSStructuredListHeaderRow from "@carbon/web-components/es/components/structured-list/structured-list-header-row.js";
import type CDSStructuredListRow from "@carbon/web-components/es/components/structured-list/structured-list-row.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-structured-list",
})
export class CdsStructuredList extends CarbonElement<CDSStructuredList> {
  @Input({ transform: flag }) set condensed(value: boolean) {
    this.set("condensed", value);
  }
  @Input({ transform: flag }) set flush(value: boolean) {
    this.set("flush", value);
  }
  @Input() set selectionName(value: string) {
    this.set("selectionName", value);
  }
}

@Directive({
  selector: "cds-structured-list-body",
})
export class CdsStructuredListBody extends CarbonElement<CDSStructuredListBody> {}

@Directive({
  selector: "cds-structured-list-cell",
})
export class CdsStructuredListCell extends CarbonElement<CDSStructuredListCell> {}

@Directive({
  selector: "cds-structured-list-head",
})
export class CdsStructuredListHead extends CarbonElement<CDSStructuredListHeader> {}

@Directive({
  selector: "cds-structured-list-header-cell",
})
export class CdsStructuredListHeaderCell extends CarbonElement<CDSStructuredListHeaderCell> {}

@Directive({
  selector: "cds-structured-list-header-cell-skeleton",
})
export class CdsStructuredListHeaderCellSkeleton extends CarbonElement<CDSStructuredListHeaderCellSkeleton> {}

@Directive({
  selector: "cds-structured-list-header-row",
})
export class CdsStructuredListHeaderRow extends CarbonElement<CDSStructuredListHeaderRow> {
  @Input() set selectionName(value: string) {
    this.set("selectionName", value);
  }
}

@Directive({
  selector: "cds-structured-list-row",
})
export class CdsStructuredListRow extends CarbonElement<CDSStructuredListRow> {
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set selectionIconTitle(value: string) {
    this.set("selectionIconTitle", value);
  }
  @Input() set selectionName(value: string) {
    this.set("selectionName", value);
  }
  @Input() set selectionValue(value: string) {
    this.set("selectionValue", value);
  }
}

interface CdsStructuredListDom extends CDSStructuredList {
  addEventListener: KnownEvents;
}
interface CdsStructuredListBodyDom extends CDSStructuredListBody {
  addEventListener: KnownEvents;
}
interface CdsStructuredListCellDom extends CDSStructuredListCell {
  addEventListener: KnownEvents;
}
interface CdsStructuredListHeadDom extends CDSStructuredListHeader {
  addEventListener: KnownEvents;
}
interface CdsStructuredListHeaderCellDom extends CDSStructuredListHeaderCell {
  addEventListener: KnownEvents;
}
interface CdsStructuredListHeaderCellSkeletonDom extends CDSStructuredListHeaderCellSkeleton {
  addEventListener: KnownEvents;
}
interface CdsStructuredListHeaderRowDom extends CDSStructuredListHeaderRow {
  addEventListener: KnownEvents;
}
interface CdsStructuredListRowDom extends CDSStructuredListRow {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-structured-list": CdsStructuredListDom;
    "cds-structured-list-body": CdsStructuredListBodyDom;
    "cds-structured-list-cell": CdsStructuredListCellDom;
    "cds-structured-list-head": CdsStructuredListHeadDom;
    "cds-structured-list-header-cell": CdsStructuredListHeaderCellDom;
    "cds-structured-list-header-cell-skeleton": CdsStructuredListHeaderCellSkeletonDom;
    "cds-structured-list-header-row": CdsStructuredListHeaderRowDom;
    "cds-structured-list-row": CdsStructuredListRowDom;
  }
}
