// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/toggle-tip/index.js";
import { Directive, Input } from "@angular/core";
import type CDSToggletip from "@carbon/web-components/es/components/toggle-tip/toggletip.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-toggletip",
})
export class CdsToggletip extends CarbonElement<CDSToggletip> {
  @Input() set alignment(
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
    this.set("alignment", value);
  }
  @Input() set alignmentAxisOffset(value: number) {
    this.set("alignmentAxisOffset", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set buttonLabel(value: string) {
    this.set("buttonLabel", value);
  }
  @Input({ transform: flag }) set defaultOpen(value: boolean) {
    this.set("defaultOpen", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
}

interface CdsToggletipDom extends CDSToggletip {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-toggletip": CdsToggletipDom;
  }
}
