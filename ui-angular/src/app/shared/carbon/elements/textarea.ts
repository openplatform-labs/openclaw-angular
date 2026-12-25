// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/textarea/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSTextarea from "@carbon/web-components/es/components/textarea/textarea.js";
import type CDSTextareaSkeleton from "@carbon/web-components/es/components/textarea/textarea-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: helper-text, label-text, validity-message. */
@Directive({
  selector: "cds-textarea",
  host: { "(input)": "valueChange.emit(element.value)" },
})
export class CdsTextarea extends CarbonElement<CDSTextarea> {
  readonly valueChange = output<string>();
  @Input() set autocomplete(value: string) {
    this.set("autocomplete", value);
  }
  @Input() set cols(value: number) {
    this.set("cols", value);
  }
  @Input() set counterMode(value: "character" | "word") {
    this.set("counterMode", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set enableCounter(value: boolean) {
    this.set("enableCounter", value);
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
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set maxCount(value: number) {
    this.set("maxCount", value);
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
  @Input() set rows(value: number) {
    this.set("rows", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
  @Input() set tooltipAlignment(value: "start" | "center" | "end") {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipDirection(value: "top" | "right" | "bottom" | "left") {
    this.set("tooltipDirection", value);
  }
  @Input() set type(value: "email" | "password" | "tel" | "text" | "url") {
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
  selector: "cds-textarea-skeleton",
})
export class CdsTextareaSkeleton extends CarbonElement<CDSTextareaSkeleton> {
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
}

interface CdsTextareaDom extends CDSTextarea {
  addEventListener: KnownEvents;
}
interface CdsTextareaSkeletonDom extends CDSTextareaSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-textarea": CdsTextareaDom;
    "cds-textarea-skeleton": CdsTextareaSkeletonDom;
  }
}
