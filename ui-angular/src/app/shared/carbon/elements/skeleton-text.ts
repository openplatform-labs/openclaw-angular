// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/skeleton-text/index.js";
import { Directive, Input } from "@angular/core";
import type CDSSkeletonText from "@carbon/web-components/es/components/skeleton-text/skeleton-text.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-skeleton-text",
})
export class CdsSkeletonText extends CarbonElement<CDSSkeletonText> {
  @Input({ transform: flag }) set heading(value: boolean) {
    this.set("heading", value);
  }
  @Input() set lineCount(value: number) {
    this.set("lineCount", value);
  }
  @Input() set optionalClasses(value: unknown) {
    this.set("optionalClasses", value);
  }
  @Input({ transform: flag }) set paragraph(value: boolean) {
    this.set("paragraph", value);
  }
  @Input() set width(value: string) {
    this.set("width", value);
  }
}

interface CdsSkeletonTextDom extends CDSSkeletonText {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-skeleton-text": CdsSkeletonTextDom;
  }
}
