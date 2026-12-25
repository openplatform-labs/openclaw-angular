// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/date-picker/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSDatePicker from "@carbon/web-components/es/components/date-picker/date-picker.js";
import type CDSDatePickerInput from "@carbon/web-components/es/components/date-picker/date-picker-input.js";
import type CDSDatePickerInputSkeleton from "@carbon/web-components/es/components/date-picker/date-picker-input-skeleton.js";
import { CarbonElement, flag, isoDates, type KnownEvents } from "../carbon-element";

/** Events: cds-date-picker-changed, cds-date-picker-flatpickr-error. */
@Directive({
  selector: "cds-date-picker",
  host: { "(cds-date-picker-changed)": "valueChange.emit(isoDates($event.detail.selectedDates))" },
})
export class CdsDatePicker extends CarbonElement<CDSDatePicker> {
  readonly valueChange = output<string>();
  protected readonly isoDates = isoDates;
  @Input({ transform: flag }) set allowInput(value: boolean) {
    this.set("allowInput", value);
  }
  @Input() set calendar(value: unknown) {
    this.set("calendar", value);
  }
  @Input({ transform: flag }) set closeOnSelect(value: boolean) {
    this.set("closeOnSelect", value);
  }
  @Input() set dateFormat(value: string) {
    this.set("dateFormat", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set enabledRange(value: string) {
    this.set("enabledRange", value);
  }
  @Input() set locale(value: unknown) {
    this.set("locale", value);
  }
  @Input() set maxDate(value: string) {
    this.set("maxDate", value);
  }
  @Input() set minDate(value: string) {
    this.set("minDate", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

@Directive({
  selector: "cds-date-picker-input",
})
export class CdsDatePickerInput extends CarbonElement<CDSDatePickerInput> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input() set input(value: unknown) {
    this.set("input", value);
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
  @Input() set kind(value: "simple" | "single" | "from" | "to") {
    this.set("kind", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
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
  @Input({ transform: flag }) set short(value: boolean) {
    this.set("short", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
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
  selector: "cds-date-picker-input-skeleton",
})
export class CdsDatePickerInputSkeleton extends CarbonElement<CDSDatePickerInputSkeleton> {
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input({ transform: flag }) set range(value: boolean) {
    this.set("range", value);
  }
}

interface CdsDatePickerDom extends CDSDatePicker {
  addEventListener: KnownEvents;
}
interface CdsDatePickerInputDom extends CDSDatePickerInput {
  addEventListener: KnownEvents;
}
interface CdsDatePickerInputSkeletonDom extends CDSDatePickerInputSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-date-picker": CdsDatePickerDom;
    "cds-date-picker-input": CdsDatePickerInputDom;
    "cds-date-picker-input-skeleton": CdsDatePickerInputSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-date-picker-changed": CustomEvent<{ selectedDates: Date[] }>;
    "cds-date-picker-flatpickr-error": CustomEvent<unknown>;
  }
}
