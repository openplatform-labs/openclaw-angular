// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/multi-select/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSMultiSelect from "@carbon/web-components/es/components/multi-select/multi-select.js";
import type CDSMultiSelectItem from "@carbon/web-components/es/components/multi-select/multi-select-item.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-multi-select-beingselected, cds-multi-select-selected, cds-multi-select-beingtoggled, cds-multi-select-toggled, cds-dropdown-beingselected, cds-dropdown-beingtoggled, cds-dropdown-selected, cds-dropdown-toggled. */
@Directive({
  selector: "cds-multi-select",
  host: { "(cds-multi-select-selected)": "valueChange.emit(element.value)" },
})
export class CdsMultiSelect extends CarbonList<CDSMultiSelect> {
  readonly valueChange = output<string>();
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set autocomplete(value: string) {
    this.set("autocomplete", value);
  }
  @Input() set clearSelectionDescription(value: string) {
    this.set("clearSelectionDescription", value);
  }
  @Input() set clearSelectionLabel(value: string) {
    this.set("clearSelectionLabel", value);
  }
  @Input() set clearSelectionText(value: string) {
    this.set("clearSelectionText", value);
  }
  @Input() set compareItems(
    value: (itemA: string, itemB: string, options: { locale: string }) => number,
  ) {
    this.set("compareItems", value);
  }
  @Input() set direction(value: "top" | "bottom") {
    this.set("direction", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set filterable(value: boolean) {
    this.set("filterable", value);
  }
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set invalidText(value: string) {
    this.set("invalidText", value);
  }
  @Input({ transform: flag }) set isFluid(value: boolean) {
    this.set("isFluid", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set locale(value: string) {
    this.set("locale", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input({ transform: flag }) set required(value: boolean) {
    this.set("required", value);
  }
  @Input() set requiredValidityMessage(value: string) {
    this.set("requiredValidityMessage", value);
  }
  @Input({ transform: flag }) set selectAll(value: boolean) {
    this.set("selectAll", value);
  }
  @Input() set selectionFeedback(value: "fixed" | "top" | "top-after-reopen") {
    this.set("selectionFeedback", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set sortItems(value: unknown) {
    this.set("sortItems", value);
  }
  @Input() set titleText(value: string) {
    this.set("titleText", value);
  }
  @Input() set toggleLabelClosed(value: string) {
    this.set("toggleLabelClosed", value);
  }
  @Input() set toggleLabelOpen(value: string) {
    this.set("toggleLabelOpen", value);
  }
  @Input() set type(value: "" | "inline") {
    this.set("type", value);
  }
  @Input() set validityMessage(value: string) {
    this.set("validityMessage", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
  @Input() set warnText(value: string) {
    this.set("warnText", value);
  }
}

@Directive({
  selector: "cds-multi-select-item",
})
export class CdsMultiSelectItem extends CarbonElement<CDSMultiSelectItem> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set filtered(value: boolean) {
    this.set("filtered", value);
  }
  @Input({ transform: flag }) set indeterminate(value: boolean) {
    this.set("indeterminate", value);
  }
  @Input({ transform: flag }) set isSelectAll(value: boolean) {
    this.set("isSelectAll", value);
  }
  @Input() set selectionName(value: string) {
    this.set("selectionName", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set value(value: string) {
    this.element.setAttribute("value", value);
  }
}

interface CdsMultiSelectDom extends CDSMultiSelect {
  addEventListener: KnownEvents;
}
interface CdsMultiSelectItemDom extends CDSMultiSelectItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-multi-select": CdsMultiSelectDom;
    "cds-multi-select-item": CdsMultiSelectItemDom;
  }
  interface HTMLElementEventMap {
    "cds-dropdown-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-dropdown-beingtoggled": CustomEvent<{ open: boolean }>;
    "cds-dropdown-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-dropdown-toggled": CustomEvent<{ open: boolean }>;
    "cds-multi-select-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-multi-select-beingtoggled": CustomEvent<{ open: boolean }>;
    "cds-multi-select-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-multi-select-toggled": CustomEvent<{ open: boolean }>;
  }
}
