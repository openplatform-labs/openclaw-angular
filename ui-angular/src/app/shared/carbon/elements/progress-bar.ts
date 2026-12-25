// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/progress-bar/index.js";
import { Directive, Input } from "@angular/core";
import type CDSProgressBar from "@carbon/web-components/es/components/progress-bar/progress-bar.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-progress-bar",
})
export class CdsProgressBar extends CarbonElement<CDSProgressBar> {
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set max(value: number) {
    this.set("max", value);
  }
  @Input() set size(value: "small" | "big") {
    this.set("size", value);
  }
  @Input() set status(value: "active" | "finished" | "error") {
    this.set("status", value);
  }
  @Input() set type(value: "default" | "inline" | "indented") {
    this.set("type", value);
  }
  @Input() set value(value: number) {
    this.set("value", value);
  }
}

interface CdsProgressBarDom extends CDSProgressBar {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-progress-bar": CdsProgressBarDom;
  }
}
