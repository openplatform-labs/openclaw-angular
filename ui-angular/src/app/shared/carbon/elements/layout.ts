// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/layout/index.js";
import { Directive, Input } from "@angular/core";
import type CDSLayout from "@carbon/web-components/es/components/layout/layout.js";
import type CDSLayoutConstraint from "@carbon/web-components/es/components/layout/layout-constraint.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-layout",
})
export class CdsLayout extends CarbonElement<CDSLayout> {
  @Input() set density(value: "condensed" | "normal") {
    this.set("density", value);
  }
  @Input() set size(value: "sm" | "md" | "lg" | "xl" | "2xl" | "xs") {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-layout-constraint",
})
export class CdsLayoutConstraint extends CarbonElement<CDSLayoutConstraint> {
  @Input() set sizeDefault(value: "sm" | "md" | "lg" | "xl" | "2xl" | "xs") {
    this.set("sizeDefault", value);
  }
  @Input() set sizeMax(value: "sm" | "md" | "lg" | "xl" | "2xl" | "xs") {
    this.set("sizeMax", value);
  }
  @Input() set sizeMin(value: "sm" | "md" | "lg" | "xl" | "2xl" | "xs") {
    this.set("sizeMin", value);
  }
}

interface CdsLayoutDom extends CDSLayout {
  addEventListener: KnownEvents;
}
interface CdsLayoutConstraintDom extends CDSLayoutConstraint {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-layout": CdsLayoutDom;
    "cds-layout-constraint": CdsLayoutConstraintDom;
  }
}
