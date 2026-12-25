// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/slider/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSSlider from "@carbon/web-components/es/components/slider/slider.js";
import type CDSSliderInput from "@carbon/web-components/es/components/slider/slider-input.js";
import type CDSSliderSkeleton from "@carbon/web-components/es/components/slider/slider-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: label-text, max-text, min-text. Events: cds-slider-input-changed, cds-slider-changed. */
@Directive({
  selector: "cds-slider",
  host: { "(cds-slider-changed)": "valueChange.emit(element.value)" },
})
export class CdsSlider extends CarbonElement<CDSSlider> {
  readonly valueChange = output<number>();
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set formatLabel(value: (value: number, label: string | undefined) => string) {
    this.set("formatLabel", value);
  }
  @Input() set formatMaxText(value: (max: string, maxLabel: string | undefined) => string) {
    this.set("formatMaxText", value);
  }
  @Input() set formatMinText(value: (min: string, minLabel: string | undefined) => string) {
    this.set("formatMinText", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input({ transform: flag }) set hideTextInput(value: boolean) {
    this.set("hideTextInput", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set invalidText(value: string) {
    this.set("invalidText", value);
  }
  @Input({ transform: flag }) set isValid(value: boolean) {
    this.set("isValid", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set max(value: string) {
    this.set("max", value);
  }
  @Input() set maxLabel(value: string) {
    this.set("maxLabel", value);
  }
  @Input() set min(value: string) {
    this.set("min", value);
  }
  @Input() set minLabel(value: string) {
    this.set("minLabel", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set onDrag(value: unknown) {
    this.set("onDrag", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
  }
  @Input({ transform: flag }) set required(value: boolean) {
    this.set("required", value);
  }
  @Input() set step(value: string) {
    this.set("step", value);
  }
  @Input() set stepMultiplier(value: string) {
    this.set("stepMultiplier", value);
  }
  @Input() set unstable_valueUpper(value: number) {
    this.set("unstable_valueUpper", value);
  }
  @Input() set value(value: number) {
    this.set("value", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
  @Input() set warnText(value: string) {
    this.set("warnText", value);
  }
}

/** Events: cds-slider-input-changed. */
@Directive({
  selector: "cds-slider-input",
})
export class CdsSliderInput extends CarbonElement<CDSSliderInput> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hideTextInput(value: boolean) {
    this.set("hideTextInput", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set max(value: string) {
    this.set("max", value);
  }
  @Input() set min(value: string) {
    this.set("min", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
  }
  @Input() set step(value: string) {
    this.set("step", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input() set value(value: number) {
    this.set("value", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
}

@Directive({
  selector: "cds-slider-skeleton",
})
export class CdsSliderSkeleton extends CarbonElement<CDSSliderSkeleton> {
  @Input({ transform: flag }) set twoHandles(value: boolean) {
    this.set("twoHandles", value);
  }
}

interface CdsSliderDom extends CDSSlider {
  addEventListener: KnownEvents;
}
interface CdsSliderInputDom extends CDSSliderInput {
  addEventListener: KnownEvents;
}
interface CdsSliderSkeletonDom extends CDSSliderSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-slider": CdsSliderDom;
    "cds-slider-input": CdsSliderInputDom;
    "cds-slider-skeleton": CdsSliderSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-slider-changed": CustomEvent<{ value: number }>;
    "cds-slider-input-changed": CustomEvent<unknown>;
  }
}
