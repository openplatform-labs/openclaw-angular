// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/inline-loading/index.js";
import { Directive, Input } from "@angular/core";
import type CDSInlineLoading from "@carbon/web-components/es/components/inline-loading/inline-loading.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

/** Events: cds-inline-loading-onsuccess. */
@Directive({
  selector: "cds-inline-loading",
})
export class CdsInlineLoading extends CarbonElement<CDSInlineLoading> {
  @Input() set iconDescription(value: string) {
    this.set("iconDescription", value);
  }
  @Input() set status(value: "inactive" | "active" | "finished" | "error") {
    this.set("status", value);
  }
  @Input() set successDelay(value: number) {
    this.set("successDelay", value);
  }
}

interface CdsInlineLoadingDom extends CDSInlineLoading {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-inline-loading": CdsInlineLoadingDom;
  }
  interface HTMLElementEventMap {
    "cds-inline-loading-onsuccess": CustomEvent<unknown>;
  }
}
