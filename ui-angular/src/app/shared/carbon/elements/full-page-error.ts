// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/full-page-error/index.js";
import { Directive, Input } from "@angular/core";
import type CDSFullPageError from "@carbon/web-components/es/components/full-page-error/full-page-error.js";
import { CarbonElement } from "../carbon-element";

@Directive({
  selector: "cds-full-page-error",
})
export class CdsFullPageError extends CarbonElement<CDSFullPageError> {
  @Input() set description(value: string) {
    this.set("description", value);
  }
  @Input() set kind(value: "custom" | "403" | "404") {
    this.set("kind", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
}
