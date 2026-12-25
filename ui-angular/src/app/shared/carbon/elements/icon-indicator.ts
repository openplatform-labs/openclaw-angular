// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/icon-indicator/index.js";
import { Directive, Input } from "@angular/core";
import type CDSIconIndicator from "@carbon/web-components/es/components/icon-indicator/icon-indicator.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-icon-indicator",
})
export class CdsIconIndicator extends CarbonElement<CDSIconIndicator> {
  @Input() set align(
    value:
      | "top"
      | "top-left"
      | "top-right"
      | "top-start"
      | "top-end"
      | "bottom"
      | "bottom-left"
      | "bottom-right"
      | "bottom-start"
      | "bottom-end"
      | "left"
      | "left-bottom"
      | "left-top"
      | "left-start"
      | "left-end"
      | "right"
      | "right-bottom"
      | "right-top"
      | "right-start"
      | "right-end",
  ) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set compact(value: boolean) {
    this.set("compact", value);
  }
  @Input() set iconDescription(value: string) {
    this.set("iconDescription", value);
  }
  @Input() set kind(
    value:
      | "failed"
      | "caution-major"
      | "caution-minor"
      | "undefined"
      | "succeeded"
      | "normal"
      | "in-progress"
      | "incomplete"
      | "not-started"
      | "pending"
      | "unknown"
      | "informative",
  ) {
    this.set("kind", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set size(value: number) {
    this.set("size", value);
  }
}

interface CdsIconIndicatorDom extends CDSIconIndicator {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-icon-indicator": CdsIconIndicatorDom;
  }
}
