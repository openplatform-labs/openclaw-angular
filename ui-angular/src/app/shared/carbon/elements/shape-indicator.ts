// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/shape-indicator/index.js";
import { Directive, Input } from "@angular/core";
import type CDSShapeIndicator from "@carbon/web-components/es/components/shape-indicator/shape-indicator.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-shape-indicator",
})
export class CdsShapeIndicator extends CarbonElement<CDSShapeIndicator> {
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
  @Input() set kind(
    value:
      | "failed"
      | "critical"
      | "high"
      | "medium"
      | "low"
      | "cautious"
      | "undefined"
      | "stable"
      | "informative"
      | "incomplete"
      | "draft",
  ) {
    this.set("kind", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set shapeDescription(value: string) {
    this.set("shapeDescription", value);
  }
  @Input() set textSize(value: number) {
    this.set("textSize", value);
  }
}

interface CdsShapeIndicatorDom extends CDSShapeIndicator {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-shape-indicator": CdsShapeIndicatorDom;
  }
}
