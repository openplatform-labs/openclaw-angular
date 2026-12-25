// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/dropdown/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSDropdown from "@carbon/web-components/es/components/dropdown/dropdown.js";
import type CDSDropdownItem from "@carbon/web-components/es/components/dropdown/dropdown-item.js";
import type CDSDropdownSkeleton from "@carbon/web-components/es/components/dropdown/dropdown-skeleton.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-dropdown-beingselected, cds-dropdown-beingtoggled, cds-dropdown-selected, cds-dropdown-toggled. */
@Directive({
  selector: "cds-dropdown",
  host: { "(cds-dropdown-selected)": "valueChange.emit(element.value)" },
})
export class CdsDropdown extends CarbonList<CDSDropdown> {
  readonly valueChange = output<string>();
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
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
  selector: "cds-dropdown-item",
})
export class CdsDropdownItem extends CarbonElement<CDSDropdownItem> {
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

@Directive({
  selector: "cds-dropdown-skeleton",
})
export class CdsDropdownSkeleton extends CarbonElement<CDSDropdownSkeleton> {
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

interface CdsDropdownDom extends CDSDropdown {
  addEventListener: KnownEvents;
}
interface CdsDropdownItemDom extends CDSDropdownItem {
  addEventListener: KnownEvents;
}
interface CdsDropdownSkeletonDom extends CDSDropdownSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-dropdown": CdsDropdownDom;
    "cds-dropdown-item": CdsDropdownItemDom;
    "cds-dropdown-skeleton": CdsDropdownSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-dropdown-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-dropdown-beingtoggled": CustomEvent<{ open: boolean }>;
    "cds-dropdown-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-dropdown-toggled": CustomEvent<{ open: boolean }>;
  }
}
