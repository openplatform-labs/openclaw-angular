// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/data-table/index.js";
import { Directive, Input } from "@angular/core";
import type CDSTable from "@carbon/web-components/es/components/data-table/table.js";
import type CDSTableBatchActions from "@carbon/web-components/es/components/data-table/table-batch-actions.js";
import type CDSTableBody from "@carbon/web-components/es/components/data-table/table-body.js";
import type CDSTableCell from "@carbon/web-components/es/components/data-table/table-cell.js";
import type CDSTableCellContent from "@carbon/web-components/es/components/data-table/table-cell-content.js";
import type CDSTableExpandedRow from "@carbon/web-components/es/components/data-table/table-expanded-row.js";
import type CDSTableHead from "@carbon/web-components/es/components/data-table/table-head.js";
import type CDSTableHeader from "@carbon/web-components/es/components/data-table/table-header-title.js";
import type CDSTableHeaderCell from "@carbon/web-components/es/components/data-table/table-header-cell.js";
import type CDSTableHeaderDescription from "@carbon/web-components/es/components/data-table/table-header-description.js";
import type CDSTableHeaderRow from "@carbon/web-components/es/components/data-table/table-header-row.js";
import type CDSTableRow from "@carbon/web-components/es/components/data-table/table-row.js";
import type CDSTableSkeleton from "@carbon/web-components/es/components/data-table/table-skeleton.js";
import type CDSTableToolbar from "@carbon/web-components/es/components/data-table/table-toolbar.js";
import type CDSTableToolbarContent from "@carbon/web-components/es/components/data-table/table-toolbar-content.js";
import type CDSTableToolbarSearch from "@carbon/web-components/es/components/data-table/table-toolbar-search.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-table-header-cell-sort, cds-search, cds-table-change-selection-all, cds-table-row-change-selection, cds-table-batch-actions-cancel-clicked, cds-table-row-expando-toggled, cds-table-row-selected, cds-table-row-all-selected, cds-table-sorted, cds-table-filtered. */
@Directive({
  selector: "cds-table",
})
export class CdsTable extends CarbonElement<CDSTable> {
  @Input({ transform: flag }) set batchExpansion(value: boolean) {
    this.set("batchExpansion", value);
  }
  @Input() set collator(value: unknown) {
    this.set("collator", value);
  }
  @Input({ transform: flag }) set expandable(value: boolean) {
    this.set("expandable", value);
  }
  @Input() set filterRows(value: (rowText: string, searchString: string) => boolean) {
    this.set("filterRows", value);
  }
  @Input() set headerCount(value: number) {
    this.set("headerCount", value);
  }
  @Input({ transform: flag }) set isSelectable(value: boolean) {
    this.set("isSelectable", value);
  }
  @Input({ transform: flag }) set isSortable(value: boolean) {
    this.set("isSortable", value);
  }
  @Input() set locale(value: string) {
    this.set("locale", value);
  }
  @Input({ transform: flag }) set overflowMenuOnHover(value: boolean) {
    this.set("overflowMenuOnHover", value);
  }
  @Input({ transform: flag }) set radio(value: boolean) {
    this.set("radio", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
  @Input({ transform: flag }) set useStaticWidth(value: boolean) {
    this.set("useStaticWidth", value);
  }
  @Input({ transform: flag }) set useZebraStyles(value: boolean) {
    this.set("useZebraStyles", value);
  }
  @Input({ transform: flag }) set withHeader(value: boolean) {
    this.set("withHeader", value);
  }
  @Input({ transform: flag }) set withRowAILabels(value: boolean) {
    this.set("withRowAILabels", value);
  }
}

/** Events: cds-table-batch-actions-cancel-clicked, cds-table-batch-actions-select-all-clicked. */
@Directive({
  selector: "cds-table-batch-actions",
})
export class CdsTableBatchActions extends CarbonElement<CDSTableBatchActions> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input() set formatSelectedItemsCount(value: unknown) {
    this.set("formatSelectedItemsCount", value);
  }
  @Input() set selectedRowsCount(value: number) {
    this.set("selectedRowsCount", value);
  }
  @Input() set size(value: string) {
    this.set("size", value);
  }
  @Input() set totalRowsCount(value: number) {
    this.set("totalRowsCount", value);
  }
}

/** Events: cds-table-body-content-change. */
@Directive({
  selector: "cds-table-body",
})
export class CdsTableBody extends CarbonElement<CDSTableBody> {
  @Input({ transform: flag }) set useZebraStyles(value: boolean) {
    this.set("useZebraStyles", value);
  }
}

@Directive({
  selector: "cds-table-cell",
})
export class CdsTableCell extends CarbonElement<CDSTableCell> {
  @Input({ transform: flag }) set overflowMenuOnHover(value: boolean) {
    this.set("overflowMenuOnHover", value);
  }
  @Input() set size(value: unknown) {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-table-cell-content",
})
export class CdsTableCellContent extends CarbonElement<CDSTableCellContent> {}

@Directive({
  selector: "cds-table-expanded-row",
})
export class CdsTableExpandedRow extends CarbonElement<CDSTableExpandedRow> {
  @Input() set colSpan(value: number) {
    this.set("colSpan", value);
  }
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set filtered(value: boolean) {
    this.set("filtered", value);
  }
  @Input({ transform: flag }) set highlighted(value: boolean) {
    this.set("highlighted", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
}

@Directive({
  selector: "cds-table-head",
})
export class CdsTableHead extends CarbonElement<CDSTableHead> {}

/** Events: cds-table-header-cell-sort. */
@Directive({
  selector: "cds-table-header-cell",
})
export class CdsTableHeaderCell extends CarbonElement<CDSTableHeaderCell> {
  @Input({ transform: flag }) set isExpandable(value: boolean) {
    this.set("isExpandable", value);
  }
  @Input({ transform: flag }) set isSelectable(value: boolean) {
    this.set("isSelectable", value);
  }
  @Input({ transform: flag }) set isSortable(value: boolean) {
    this.set("isSortable", value);
  }
  @Input({ transform: flag }) set sortActive(value: boolean) {
    this.set("sortActive", value);
  }
  @Input() set sortCycle(
    value:
      | "bi-states-from-ascending"
      | "bi-states-from-descending"
      | "tri-states-from-ascending"
      | "tri-states-from-descending",
  ) {
    this.set("sortCycle", value);
  }
  @Input() set sortDirection(value: "none" | "ascending" | "descending") {
    this.set("sortDirection", value);
  }
}

@Directive({
  selector: "cds-table-header-description",
})
export class CdsTableHeaderDescription extends CarbonElement<CDSTableHeaderDescription> {}

/** Events: cds-table-change-selection-all, cds-table-row-change-selection, cds-radio-button-changed, cds-checkbox-changed, cds-table-row-expando-beingtoggled, cds-table-row-expando-toggled. */
@Directive({
  selector: "cds-table-header-row",
})
export class CdsTableHeaderRow extends CarbonElement<CDSTableHeaderRow> {
  @Input({ transform: flag }) set batchExpansion(value: boolean) {
    this.set("batchExpansion", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set filtered(value: boolean) {
    this.set("filtered", value);
  }
  @Input({ transform: flag }) set hideCheckbox(value: boolean) {
    this.set("hideCheckbox", value);
  }
  @Input({ transform: flag }) set highlighted(value: boolean) {
    this.set("highlighted", value);
  }
  @Input({ transform: flag }) set overflowMenuOnHover(value: boolean) {
    this.set("overflowMenuOnHover", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set selectionLabel(value: string) {
    this.set("selectionLabel", value);
  }
  @Input() set selectionName(value: string) {
    this.set("selectionName", value);
  }
  @Input() set selectionValue(value: string) {
    this.set("selectionValue", value);
  }
}

@Directive({
  selector: "cds-table-header-title",
})
export class CdsTableHeaderTitle extends CarbonElement<CDSTableHeader> {}

/** Events: cds-table-row-change-selection, cds-radio-button-changed, cds-checkbox-changed, cds-table-row-expando-beingtoggled, cds-table-row-expando-toggled. */
@Directive({
  selector: "cds-table-row",
})
export class CdsTableRow extends CarbonElement<CDSTableRow> {
  @Input({ transform: flag }) set batchExpansion(value: boolean) {
    this.set("batchExpansion", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set filtered(value: boolean) {
    this.set("filtered", value);
  }
  @Input({ transform: flag }) set hideCheckbox(value: boolean) {
    this.set("hideCheckbox", value);
  }
  @Input({ transform: flag }) set highlighted(value: boolean) {
    this.set("highlighted", value);
  }
  @Input({ transform: flag }) set overflowMenuOnHover(value: boolean) {
    this.set("overflowMenuOnHover", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set selectionLabel(value: string) {
    this.set("selectionLabel", value);
  }
  @Input() set selectionName(value: string) {
    this.set("selectionName", value);
  }
  @Input() set selectionValue(value: string) {
    this.set("selectionValue", value);
  }
}

@Directive({
  selector: "cds-table-skeleton",
})
export class CdsTableSkeleton extends CarbonElement<CDSTableSkeleton> {
  @Input() set columnCount(value: number) {
    this.set("columnCount", value);
  }
  @Input() set rowCount(value: number) {
    this.set("rowCount", value);
  }
  @Input({ transform: flag }) set showHeader(value: boolean) {
    this.set("showHeader", value);
  }
  @Input({ transform: flag }) set showToolbar(value: boolean) {
    this.set("showToolbar", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
  @Input() set toolbarLabel(value: string) {
    this.set("toolbarLabel", value);
  }
  @Input({ transform: flag }) set zebra(value: boolean) {
    this.set("zebra", value);
  }
}

@Directive({
  selector: "cds-table-toolbar",
})
export class CdsTableToolbar extends CarbonElement<CDSTableToolbar> {
  @Input() set size(value: unknown) {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-table-toolbar-content",
})
export class CdsTableToolbarContent extends CarbonElement<CDSTableToolbarContent> {
  @Input({ transform: flag }) set hasBatchActions(value: boolean) {
    this.set("hasBatchActions", value);
  }
  @Input() set size(value: unknown) {
    this.set("size", value);
  }
}

/** Events: cds-search-input. */
@Directive({
  selector: "cds-table-toolbar-search",
})
export class CdsTableToolbarSearch extends CarbonElement<CDSTableToolbarSearch> {
  @Input() set autoComplete(value: string) {
    this.set("autoComplete", value);
  }
  @Input() set closeButtonLabelText(value: string) {
    this.set("closeButtonLabelText", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set expandable(value: boolean) {
    this.set("expandable", value);
  }
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set hasCustomIcon(value: boolean) {
    this.set("hasCustomIcon", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input({ transform: flag }) set persistent(value: boolean) {
    this.set("persistent", value);
  }
  @Input() set placeholder(value: string) {
    this.set("placeholder", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

interface CdsTableDom extends CDSTable {
  addEventListener: KnownEvents;
}
interface CdsTableBatchActionsDom extends CDSTableBatchActions {
  addEventListener: KnownEvents;
}
interface CdsTableBodyDom extends CDSTableBody {
  addEventListener: KnownEvents;
}
interface CdsTableCellDom extends CDSTableCell {
  addEventListener: KnownEvents;
}
interface CdsTableCellContentDom extends CDSTableCellContent {
  addEventListener: KnownEvents;
}
interface CdsTableExpandedRowDom extends CDSTableExpandedRow {
  addEventListener: KnownEvents;
}
interface CdsTableHeadDom extends CDSTableHead {
  addEventListener: KnownEvents;
}
interface CdsTableHeaderCellDom extends CDSTableHeaderCell {
  addEventListener: KnownEvents;
}
interface CdsTableHeaderDescriptionDom extends CDSTableHeaderDescription {
  addEventListener: KnownEvents;
}
interface CdsTableHeaderRowDom extends CDSTableHeaderRow {
  addEventListener: KnownEvents;
}
interface CdsTableHeaderTitleDom extends CDSTableHeader {
  addEventListener: KnownEvents;
}
interface CdsTableRowDom extends CDSTableRow {
  addEventListener: KnownEvents;
}
interface CdsTableSkeletonDom extends CDSTableSkeleton {
  addEventListener: KnownEvents;
}
interface CdsTableToolbarDom extends CDSTableToolbar {
  addEventListener: KnownEvents;
}
interface CdsTableToolbarContentDom extends CDSTableToolbarContent {
  addEventListener: KnownEvents;
}
interface CdsTableToolbarSearchDom extends CDSTableToolbarSearch {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-table": CdsTableDom;
    "cds-table-batch-actions": CdsTableBatchActionsDom;
    "cds-table-body": CdsTableBodyDom;
    "cds-table-cell": CdsTableCellDom;
    "cds-table-cell-content": CdsTableCellContentDom;
    "cds-table-expanded-row": CdsTableExpandedRowDom;
    "cds-table-head": CdsTableHeadDom;
    "cds-table-header-cell": CdsTableHeaderCellDom;
    "cds-table-header-description": CdsTableHeaderDescriptionDom;
    "cds-table-header-row": CdsTableHeaderRowDom;
    "cds-table-header-title": CdsTableHeaderTitleDom;
    "cds-table-row": CdsTableRowDom;
    "cds-table-skeleton": CdsTableSkeletonDom;
    "cds-table-toolbar": CdsTableToolbarDom;
    "cds-table-toolbar-content": CdsTableToolbarContentDom;
    "cds-table-toolbar-search": CdsTableToolbarSearchDom;
  }
  interface HTMLElementEventMap {
    "cds-checkbox-changed": CustomEvent<{ checked: boolean }>;
    "cds-radio-button-changed": CustomEvent<unknown>;
    "cds-search": CustomEvent<unknown>;
    "cds-search-input": CustomEvent<{ value: string }>;
    "cds-table-batch-actions-cancel-clicked": CustomEvent<unknown>;
    "cds-table-batch-actions-select-all-clicked": CustomEvent<unknown>;
    "cds-table-body-content-change": CustomEvent<unknown>;
    "cds-table-change-selection-all": CustomEvent<unknown>;
    "cds-table-filtered": CustomEvent<unknown>;
    "cds-table-header-cell-sort": CustomEvent<unknown>;
    "cds-table-row-all-selected": CustomEvent<unknown>;
    "cds-table-row-change-selection": CustomEvent<unknown>;
    "cds-table-row-expando-beingtoggled": CustomEvent<unknown>;
    "cds-table-row-expando-toggled": CustomEvent<unknown>;
    "cds-table-row-selected": CustomEvent<unknown>;
    "cds-table-sorted": CustomEvent<unknown>;
  }
}
