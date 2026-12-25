// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/heading/index.js";
import { Directive } from "@angular/core";
import type CDSHeading from "@carbon/web-components/es/components/heading/heading.js";
import type CDSSection from "@carbon/web-components/es/components/heading/heading.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-heading",
})
export class CdsHeading extends CarbonElement<CDSHeading> {}

@Directive({
  selector: "cds-section",
})
export class CdsSection extends CarbonElement<CDSSection> {}

interface CdsHeadingDom extends CDSHeading {
  addEventListener: KnownEvents;
}
interface CdsSectionDom extends CDSSection {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-heading": CdsHeadingDom;
    "cds-section": CdsSectionDom;
  }
}
