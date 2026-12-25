// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/skeleton-icon/index.js";
import { Directive } from "@angular/core";
import type CDSSkeletonIcon from "@carbon/web-components/es/components/skeleton-icon/skeleton-icon.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-skeleton-icon",
})
export class CdsSkeletonIcon extends CarbonElement<CDSSkeletonIcon> {}

interface CdsSkeletonIconDom extends CDSSkeletonIcon {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-skeleton-icon": CdsSkeletonIconDom;
  }
}
