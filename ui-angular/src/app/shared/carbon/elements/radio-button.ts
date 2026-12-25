// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/radio-button/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSRadioButton from "@carbon/web-components/es/components/radio-button/radio-button.js";
import type CDSRadioButtonGroup from "@carbon/web-components/es/components/radio-button/radio-button-group.js";
import type CDSRadioButtonSkeleton from "@carbon/web-components/es/components/radio-button/radio-button-skeleton.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-radio-button-changed. */
@Directive({
  selector: "cds-radio-button",
})
export class CdsRadioButton extends CarbonElement<CDSRadioButton> {
  @Input({ transform: flag }) set checked(value: boolean) {
    this.set("checked", value);
  }
  @Input({ transform: flag }) set dataTable(value: boolean) {
    this.set("dataTable", value);
  }
  @Input({ transform: flag }) set defaultChecked(value: boolean) {
    this.set("defaultChecked", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set disabledItem(value: boolean) {
    this.set("disabledItem", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set labelPosition(value: "left" | "right") {
    this.set("labelPosition", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set orientation(value: "horizontal" | "vertical") {
    this.set("orientation", value);
  }
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input({ transform: flag }) set required(value: boolean) {
    this.set("required", value);
  }
  @Input() set value(value: string) {
    this.element.setAttribute("value", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
  @Input() set warnText(value: string) {
    this.set("warnText", value);
  }
}

/** Events: cds-radio-button-group-changed, cds-radio-button-changed. */
@Directive({
  selector: "cds-radio-button-group",
  host: { "(cds-radio-button-group-changed)": "valueChange.emit(element.value)" },
})
export class CdsRadioButtonGroup extends CarbonList<CDSRadioButtonGroup> {
  readonly valueChange = output<string>();
  @Input() set defaultSelected(value: string) {
    this.set("defaultSelected", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set invalidText(value: string) {
    this.set("invalidText", value);
  }
  @Input() set labelPosition(value: "left" | "right") {
    this.set("labelPosition", value);
  }
  @Input() set legendText(value: string) {
    this.set("legendText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set orientation(value: "horizontal" | "vertical") {
    this.set("orientation", value);
  }
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input({ transform: flag }) set required(value: boolean) {
    this.set("required", value);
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
  selector: "cds-radio-button-skeleton",
})
export class CdsRadioButtonSkeleton extends CarbonElement<CDSRadioButtonSkeleton> {}

interface CdsRadioButtonDom extends CDSRadioButton {
  addEventListener: KnownEvents;
}
interface CdsRadioButtonGroupDom extends CDSRadioButtonGroup {
  addEventListener: KnownEvents;
}
interface CdsRadioButtonSkeletonDom extends CDSRadioButtonSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-radio-button": CdsRadioButtonDom;
    "cds-radio-button-group": CdsRadioButtonGroupDom;
    "cds-radio-button-skeleton": CdsRadioButtonSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-radio-button-changed": CustomEvent<unknown>;
    "cds-radio-button-group-changed": CustomEvent<{ value: string; name: string }>;
  }
}
