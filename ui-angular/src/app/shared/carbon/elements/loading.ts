// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/loading/index.js";
import { Directive, Input } from "@angular/core";
import type CDSLoading from "@carbon/web-components/es/components/loading/loading.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-loading",
})
export class CdsLoading extends CarbonElement<CDSLoading> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input() set description(value: string) {
    this.set("description", value);
  }
  @Input({ transform: flag }) set overlay(value: boolean) {
    this.set("overlay", value);
  }
  @Input({ transform: flag }) set small(value: boolean) {
    this.set("small", value);
  }
}

interface CdsLoadingDom extends CDSLoading {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-loading": CdsLoadingDom;
  }
}
