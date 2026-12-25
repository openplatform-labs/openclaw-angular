// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/combo-box/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSComboBox from "@carbon/web-components/es/components/combo-box/combo-box.js";
import type CDSComboBoxItem from "@carbon/web-components/es/components/combo-box/combo-box-item.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-combo-box-beingselected, cds-combo-box-beingtoggled, cds-combo-box-selected, cds-combo-box-toggled, cds-dropdown-beingselected, cds-dropdown-beingtoggled, cds-dropdown-selected, cds-dropdown-toggled. */
@Directive({
  selector: "cds-combo-box",
  host: { "(cds-combo-box-selected)": "valueChange.emit(element.value)" },
})
export class CdsComboBox extends CarbonList<CDSComboBox> {
  readonly valueChange = output<string>();
  @Input({ transform: flag }) set allowCustomValue(value: boolean) {
    this.set("allowCustomValue", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set clearSelectionLabel(value: string) {
    this.set("clearSelectionLabel", value);
  }
  @Input() set direction(value: "top" | "bottom") {
    this.set("direction", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input() set inputLabel(value: string) {
    this.set("inputLabel", value);
  }
  @Input() set inputProps(value: unknown) {
    this.set("inputProps", value);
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
  @Input() set itemMatches(value: unknown) {
    this.set("itemMatches", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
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
  @Input() set shouldFilterItem(value: unknown) {
    this.set("shouldFilterItem", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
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
  @Input({ transform: flag }) set typeahead(value: boolean) {
    this.set("typeahead", value);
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
  selector: "cds-combo-box-item",
})
export class CdsComboBoxItem extends CarbonElement<CDSComboBoxItem> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set value(value: string) {
    this.element.setAttribute("value", value);
  }
}

interface CdsComboBoxDom extends CDSComboBox {
  addEventListener: KnownEvents;
}
interface CdsComboBoxItemDom extends CDSComboBoxItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-combo-box": CdsComboBoxDom;
    "cds-combo-box-item": CdsComboBoxItemDom;
  }
  interface HTMLElementEventMap {
    "cds-combo-box-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-combo-box-beingtoggled": CustomEvent<{ open: boolean }>;
    "cds-combo-box-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-combo-box-toggled": CustomEvent<{ open: boolean }>;
    "cds-dropdown-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-dropdown-beingtoggled": CustomEvent<{ open: boolean }>;
    "cds-dropdown-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-dropdown-toggled": CustomEvent<{ open: boolean }>;
  }
}
