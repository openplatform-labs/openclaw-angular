// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/add-select/index.js";
import { Directive, Input } from "@angular/core";
import type CDSAddSelect from "@carbon/web-components/es/components/add-select/add-select.js";
import type CDSAddSelectBody from "@carbon/web-components/es/components/add-select/add-select-body.js";
import type CDSAddSelectColumn from "@carbon/web-components/es/components/add-select/add-select-column.js";
import type CDSAddSelectItemPanel from "@carbon/web-components/es/components/add-select/add-select-item-panel.js";
import type CDSAddSelectRow from "@carbon/web-components/es/components/add-select/add-select-row.js";
import type CDSAddSelectSelectionSummary from "@carbon/web-components/es/components/add-select/add-select-selection-summary.js";
import type CDSAddSelectSelectionSummaryItem from "@carbon/web-components/es/components/add-select/add-select-selection-summary-item.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: default. */
@Directive({
  selector: "cds-add-select",
})
export class CdsAddSelect extends CarbonElement<CDSAddSelect> {
  @Input({ transform: flag }) set multi(value: boolean) {
    this.set("multi", value);
  }
}

/** Slots: default, header, actions, sub-header-actions. Events: cds-add-select-body-search, cds-add-select-body-breadcrumb-click. */
@Directive({
  selector: "cds-add-select-body",
})
export class CdsAddSelectBody extends CarbonElement<CDSAddSelectBody> {
  @Input() set globalSearchLabel(value: string) {
    this.set("globalSearchLabel", value);
  }
  @Input() set globalSearchPlaceholder(value: string) {
    this.set("globalSearchPlaceholder", value);
  }
  @Input({ transform: flag }) set hideSearch(value: boolean) {
    this.set("hideSearch", value);
  }
  @Input() set itemCount(value: number) {
    this.set("itemCount", value);
  }
  @Input() set itemsLabel(value: string) {
    this.set("itemsLabel", value);
  }
  @Input() set layout(value: "vertical" | "horizontal") {
    this.set("layout", value);
  }
  @Input() set path(value: { id: string; title: string }[]) {
    this.set("path", value);
  }
  @Input() set searchResultsTitle(value: string) {
    this.set("searchResultsTitle", value);
  }
}

/** Slots: default, actions. Events: cds-add-select-column-search, cds-add-select-column-select-all. */
@Directive({
  selector: "cds-add-select-column",
})
export class CdsAddSelectColumn extends CarbonElement<CDSAddSelectColumn> {
  @Input({ transform: flag }) set allIndeterminate(value: boolean) {
    this.set("allIndeterminate", value);
  }
  @Input({ transform: flag }) set allSelected(value: boolean) {
    this.set("allSelected", value);
  }
  @Input({ transform: flag }) set hideSearch(value: boolean) {
    this.set("hideSearch", value);
  }
  @Input() set itemCount(value: number) {
    this.set("itemCount", value);
  }
  @Input({ transform: flag }) set multi(value: boolean) {
    this.set("multi", value);
  }
  @Input() set searchLabel(value: string) {
    this.set("searchLabel", value);
  }
  @Input() set searchPlaceholder(value: string) {
    this.set("searchPlaceholder", value);
  }
  @Input({ transform: flag }) set showSelectAll(value: boolean) {
    this.set("showSelectAll", value);
  }
}

/** Slots: default, render-item. Events: cds-add-select-item-panel-close. */
@Directive({
  selector: "cds-add-select-item-panel",
})
export class CdsAddSelectItemPanel extends CarbonElement<CDSAddSelectItemPanel> {
  @Input() set closeIconDescription(value: string) {
    this.set("closeIconDescription", value);
  }
  @Input() set item(value: unknown) {
    this.set("item", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set showCloseButton(value: boolean) {
    this.set("showCloseButton", value);
  }
}

/** Slots: default, icon, meta. Events: cds-add-select-row-select, cds-add-select-row-navigate, cds-add-select-row-item-panel-click. */
@Directive({
  selector: "cds-add-select-row",
})
export class CdsAddSelectRow extends CarbonElement<CDSAddSelectRow> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hasChildren(value: boolean) {
    this.set("hasChildren", value);
  }
  @Input({ transform: flag }) set hasItemPanel(value: boolean) {
    this.set("hasItemPanel", value);
  }
  @Input({ transform: flag }) set indeterminate(value: boolean) {
    this.set("indeterminate", value);
  }
  @Input() set itemId(value: string) {
    this.set("itemId", value);
  }
  @Input() set itemPanelIconDescription(value: string) {
    this.set("itemPanelIconDescription", value);
  }
  @Input({ transform: flag }) set itemPanelOpen(value: boolean) {
    this.set("itemPanelOpen", value);
  }
  @Input() set parentId(value: string) {
    this.set("parentId", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input({ transform: flag }) set skeleton(value: boolean) {
    this.set("skeleton", value);
  }
  @Input() set subtitle(value: string) {
    this.set("subtitle", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

/** Slots: default, header, header-actions, empty-state. Events: cds-add-select-selection-summary-edit. */
@Directive({
  selector: "cds-add-select-selection-summary",
})
export class CdsAddSelectSelectionSummary extends CarbonElement<CDSAddSelectSelectionSummary> {
  @Input() set editIconDescription(value: string) {
    this.set("editIconDescription", value);
  }
  @Input() set selectedItemCount(value: number) {
    this.set("selectedItemCount", value);
  }
  @Input({ transform: flag }) set showEditIcon(value: boolean) {
    this.set("showEditIcon", value);
  }
}

/** Slots: default, render-item, accordion-title, accordion-body. Events: cds-add-select-selection-summary-item-remove. */
@Directive({
  selector: "cds-add-select-selection-summary-item",
})
export class CdsAddSelectSelectionSummaryItem extends CarbonElement<CDSAddSelectSelectionSummaryItem> {
  @Input({ transform: flag }) set hideRemoveButton(value: boolean) {
    this.set("hideRemoveButton", value);
  }
  @Input() set item(value: unknown) {
    this.set("item", value);
  }
  @Input() set removeButtonLabel(value: string) {
    this.set("removeButtonLabel", value);
  }
  @Input({ transform: flag }) set useAccordion(value: boolean) {
    this.set("useAccordion", value);
  }
}

interface CdsAddSelectDom extends CDSAddSelect {
  addEventListener: KnownEvents;
}
interface CdsAddSelectBodyDom extends CDSAddSelectBody {
  addEventListener: KnownEvents;
}
interface CdsAddSelectColumnDom extends CDSAddSelectColumn {
  addEventListener: KnownEvents;
}
interface CdsAddSelectItemPanelDom extends CDSAddSelectItemPanel {
  addEventListener: KnownEvents;
}
interface CdsAddSelectRowDom extends CDSAddSelectRow {
  addEventListener: KnownEvents;
}
interface CdsAddSelectSelectionSummaryDom extends CDSAddSelectSelectionSummary {
  addEventListener: KnownEvents;
}
interface CdsAddSelectSelectionSummaryItemDom extends CDSAddSelectSelectionSummaryItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-add-select": CdsAddSelectDom;
    "cds-add-select-body": CdsAddSelectBodyDom;
    "cds-add-select-column": CdsAddSelectColumnDom;
    "cds-add-select-item-panel": CdsAddSelectItemPanelDom;
    "cds-add-select-row": CdsAddSelectRowDom;
    "cds-add-select-selection-summary": CdsAddSelectSelectionSummaryDom;
    "cds-add-select-selection-summary-item": CdsAddSelectSelectionSummaryItemDom;
  }
  interface HTMLElementEventMap {
    "cds-add-select-body-breadcrumb-click": CustomEvent<unknown>;
    "cds-add-select-body-search": CustomEvent<unknown>;
    "cds-add-select-column-search": CustomEvent<unknown>;
    "cds-add-select-column-select-all": CustomEvent<unknown>;
    "cds-add-select-item-panel-close": CustomEvent<unknown>;
    "cds-add-select-row-item-panel-click": CustomEvent<unknown>;
    "cds-add-select-row-navigate": CustomEvent<unknown>;
    "cds-add-select-row-select": CustomEvent<unknown>;
    "cds-add-select-selection-summary-edit": CustomEvent<unknown>;
    "cds-add-select-selection-summary-item-remove": CustomEvent<unknown>;
  }
}
