// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/time-picker/index.js";
import { Directive, Input } from "@angular/core";
import type CDSTimePicker from "@carbon/web-components/es/components/time-picker/time-picker.js";
import type CDSTimePickerSelect from "@carbon/web-components/es/components/time-picker/time-picker-select.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: label-text, time-picker-select, validity-message. */
@Directive({
  selector: "cds-time-picker",
})
export class CdsTimePicker extends CarbonElement<CDSTimePicker> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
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
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set maxLength(value: number) {
    this.set("maxLength", value);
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
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input({ transform: flag }) set required(value: boolean) {
    this.set("required", value);
  }
  @Input() set requiredValidityMessage(value: string) {
    this.set("requiredValidityMessage", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input() set validityMessage(value: string) {
    this.set("validityMessage", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
  @Input({ transform: flag }) set warning(value: boolean) {
    this.set("warning", value);
  }
  @Input() set warningText(value: string) {
    this.set("warningText", value);
  }
}

/** Events: cds-select-selected. */
@Directive({
  selector: "cds-time-picker-select",
})
export class CdsTimePickerSelect extends CarbonElement<CDSTimePickerSelect> {
  @Input() set defaultValue(value: string) {
    this.set("defaultValue", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

interface CdsTimePickerDom extends CDSTimePicker {
  addEventListener: KnownEvents;
}
interface CdsTimePickerSelectDom extends CDSTimePickerSelect {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-time-picker": CdsTimePickerDom;
    "cds-time-picker-select": CdsTimePickerSelectDom;
  }
  interface HTMLElementEventMap {
    "cds-select-selected": CustomEvent<{ value: string }>;
  }
}
