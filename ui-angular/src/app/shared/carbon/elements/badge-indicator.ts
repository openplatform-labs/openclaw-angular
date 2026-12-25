// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/badge-indicator/index.js";
import { Directive, Input } from "@angular/core";
import type CDSBadgeIndicator from "@carbon/web-components/es/components/badge-indicator/badge-indicator.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-badge-indicator",
})
export class CdsBadgeIndicator extends CarbonElement<CDSBadgeIndicator> {
  @Input() set count(value: number) {
    this.set("count", value);
  }
}

interface CdsBadgeIndicatorDom extends CDSBadgeIndicator {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-badge-indicator": CdsBadgeIndicatorDom;
  }
}
