// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/number-input/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSNumberInput from "@carbon/web-components/es/components/number-input/number-input.js";
import type CDSNumberInputSkeleton from "@carbon/web-components/es/components/number-input/number-input-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: helper-text, label-text, validity-message. Events: cds-number-input. */
@Directive({
  selector: "cds-number-input",
  host: { "(cds-number-input)": "valueChange.emit(element.value)" },
})
export class CdsNumberInput extends CarbonElement<CDSNumberInput> {
  readonly valueChange = output<string>();
  @Input({ transform: flag }) set allowEmpty(value: boolean) {
    this.set("allowEmpty", value);
  }
  @Input() set autocomplete(value: string) {
    this.set("autocomplete", value);
  }
  @Input() set decrementButtonAssistiveText(value: string) {
    this.set("decrementButtonAssistiveText", value);
  }
  @Input() set defaultValue(value: string) {
    this.set("defaultValue", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set disableWheel(value: boolean) {
    this.set("disableWheel", value);
  }
  @Input({ transform: flag }) set enableCounter(value: boolean) {
    this.set("enableCounter", value);
  }
  @Input() set formatOptions(value: unknown) {
    this.set("formatOptions", value);
  }
  @Input() set getDecimalPlaces(value: (num: number) => number) {
    this.set("getDecimalPlaces", value);
  }
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input({ transform: flag }) set hideSteppers(value: boolean) {
    this.set("hideSteppers", value);
  }
  @Input() set iconDescription(value: string) {
    this.set("iconDescription", value);
  }
  @Input() set incrementButtonAssistiveText(value: string) {
    this.set("incrementButtonAssistiveText", value);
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
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set locale(value: string) {
    this.set("locale", value);
  }
  @Input() set max(value: string) {
    this.set("max", value);
  }
  @Input() set maxCount(value: number) {
    this.set("maxCount", value);
  }
  @Input() set min(value: string) {
    this.set("min", value);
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
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
  @Input() set step(value: string) {
    this.set("step", value);
  }
  @Input() set stepStartValue(value: number) {
    this.set("stepStartValue", value);
  }
  @Input() set tooltipAlignment(value: "start" | "center" | "end") {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipDirection(value: "top" | "right" | "bottom" | "left") {
    this.set("tooltipDirection", value);
  }
  @Input() set type(value: "number" | "text") {
    this.set("type", value);
  }
  @Input() set validate(
    value: undefined | ((value: string, locale: string) => boolean | undefined),
  ) {
    this.set("validate", value);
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
  selector: "cds-number-input-skeleton",
})
export class CdsNumberInputSkeleton extends CarbonElement<CDSNumberInputSkeleton> {
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
}

interface CdsNumberInputDom extends CDSNumberInput {
  addEventListener: KnownEvents;
}
interface CdsNumberInputSkeletonDom extends CDSNumberInputSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-number-input": CdsNumberInputDom;
    "cds-number-input-skeleton": CdsNumberInputSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-number-input": CustomEvent<{ value: string | number; direction: "up" | "down" }>;
  }
}
