// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/skip-to-content/index.js";
import { Directive, Input } from "@angular/core";
import type CDSSkipToContent from "@carbon/web-components/es/components/skip-to-content/skip-to-content.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-skip-to-content",
})
export class CdsSkipToContent extends CarbonElement<CDSSkipToContent> {
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set linkAssisstiveText(value: string) {
    this.set("linkAssisstiveText", value);
  }
}

interface CdsSkipToContentDom extends CDSSkipToContent {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-skip-to-content": CdsSkipToContentDom;
  }
}
