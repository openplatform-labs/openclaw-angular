// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/stack/index.js";
import { Directive, Input } from "@angular/core";
import type CDSStack from "@carbon/web-components/es/components/stack/stack.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-stack",
})
export class CdsStack extends CarbonElement<CDSStack> {
  @Input() set gap(value: string | number) {
    this.set("gap", value);
  }
  @Input() set orientation(value: "vertical" | "horizontal") {
    this.set("orientation", value);
  }
  @Input({ transform: flag }) set useCustomGapValue(value: boolean) {
    this.set("useCustomGapValue", value);
  }
}

interface CdsStackDom extends CDSStack {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-stack": CdsStackDom;
  }
}
