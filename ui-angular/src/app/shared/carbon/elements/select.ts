// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/select/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSSelect from "@carbon/web-components/es/components/select/select.js";
import type CDSSelectItem from "@carbon/web-components/es/components/select/select-item.js";
import type CDSSelectItemGroup from "@carbon/web-components/es/components/select/select-item-group.js";
import type CDSSelectSkeleton from "@carbon/web-components/es/components/select/select-skeleton.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Slots: helper-text, label-text, validity-message. Events: cds-select-selected. */
@Directive({
  selector: "cds-select",
  host: { "(cds-select-selected)": "valueChange.emit(element.value)" },
})
export class CdsSelect extends CarbonList<CDSSelect> {
  readonly valueChange = output<string>();
  constructor() {
    super();
    this.set("_placeholderItemValue", "");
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
  @Input({ transform: flag }) set inline(value: boolean) {
    this.set("inline", value);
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
  @Input({ transform: flag }) set labelStylesDisable(value: boolean) {
    this.set("labelStylesDisable", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set pattern(value: string) {
    this.set("pattern", value);
  }
  @Input() set placeholder(value: string) {
    this.set("placeholder", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
  }
  @Input({ transform: flag }) set required(value: boolean) {
    this.set("required", value);
  }
  @Input() set requiredValidityMessage(value: string) {
    this.set("requiredValidityMessage", value);
  }
  @Input() set selectedIndex(value: number) {
    this.set("selectedIndex", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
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
  selector: "cds-select-item",
})
export class CdsSelectItem extends CarbonElement<CDSSelectItem> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set value(value: string) {
    this.element.setAttribute("value", value);
  }
}

@Directive({
  selector: "cds-select-item-group",
})
export class CdsSelectItemGroup extends CarbonElement<CDSSelectItemGroup> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
}

@Directive({
  selector: "cds-select-skeleton",
})
export class CdsSelectSkeleton extends CarbonElement<CDSSelectSkeleton> {
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
}

interface CdsSelectDom extends CDSSelect {
  addEventListener: KnownEvents;
}
interface CdsSelectItemDom extends CDSSelectItem {
  addEventListener: KnownEvents;
}
interface CdsSelectItemGroupDom extends CDSSelectItemGroup {
  addEventListener: KnownEvents;
}
interface CdsSelectSkeletonDom extends CDSSelectSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-select": CdsSelectDom;
    "cds-select-item": CdsSelectItemDom;
    "cds-select-item-group": CdsSelectItemGroupDom;
    "cds-select-skeleton": CdsSelectSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-select-selected": CustomEvent<{ value: string }>;
  }
}
