// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/truncated-text/index.js";
import { Directive, Input } from "@angular/core";
import type CDSTruncatedText from "@carbon/web-components/es/components/truncated-text/truncated-text.js";
import { CarbonElement, flag } from "../carbon-element";

@Directive({
  selector: "cds-truncated-text",
})
export class CdsTruncatedText extends CarbonElement<CDSTruncatedText> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set collapseLabel(value: string) {
    this.set("collapseLabel", value);
  }
  @Input() set expandLabel(value: string) {
    this.set("expandLabel", value);
  }
  @Input() set lines(value: number) {
    this.set("lines", value);
  }
  @Input() set type(value: "tooltip" | "expand") {
    this.set("type", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}
