// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/skeleton-placeholder/index.js";
import { Directive, Input } from "@angular/core";
import type CDSSkeletonPlaceholder from "@carbon/web-components/es/components/skeleton-placeholder/skeleton-placeholder.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-skeleton-placeholder",
})
export class CdsSkeletonPlaceholder extends CarbonElement<CDSSkeletonPlaceholder> {
  @Input() set optionalClasses(value: unknown) {
    this.set("optionalClasses", value);
  }
}

interface CdsSkeletonPlaceholderDom extends CDSSkeletonPlaceholder {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-skeleton-placeholder": CdsSkeletonPlaceholderDom;
  }
}
