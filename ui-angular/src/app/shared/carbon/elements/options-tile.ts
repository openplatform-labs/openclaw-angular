// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/options-tile/index.js";
import { Directive, Input } from "@angular/core";
import type CDSOptionsTile from "@carbon/web-components/es/components/options-tile/options-tile.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-options-tile-open, cds-options-tile-close. */
@Directive({
  selector: "cds-options-tile",
})
export class CdsOptionsTile extends CarbonElement<CDSOptionsTile> {
  @Input({ transform: flag }) set defaultOpen(value: boolean) {
    this.set("defaultOpen", value);
  }
  @Input({ transform: flag }) set locked(value: boolean) {
    this.set("locked", value);
  }
  @Input() set lockedText(value: string) {
    this.set("lockedText", value);
  }
  @Input() set size(value: "lg" | "xl") {
    this.set("size", value);
  }
  @Input() set titleId(value: string) {
    this.set("titleId", value);
  }
  @Input() set titleText(value: string) {
    this.set("titleText", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
  @Input() set warnText(value: string) {
    this.set("warnText", value);
  }
}

interface CdsOptionsTileDom extends CDSOptionsTile {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-options-tile": CdsOptionsTileDom;
  }
  interface HTMLElementEventMap {
    "cds-options-tile-close": CustomEvent<unknown>;
    "cds-options-tile-open": CustomEvent<unknown>;
  }
}
