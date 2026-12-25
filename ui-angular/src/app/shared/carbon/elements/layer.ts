// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/layer/index.js";
import { Directive, Input } from "@angular/core";
import type CDSLayer from "@carbon/web-components/es/components/layer/layer.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: children. Events: cds-use-layer. */
@Directive({
  selector: "cds-layer",
})
export class CdsLayer extends CarbonElement<CDSLayer> {
  @Input() set level(value: number) {
    this.set("level", value);
  }
  @Input({ transform: flag }) set withBackground(value: boolean) {
    this.set("withBackground", value);
  }
}

interface CdsLayerDom extends CDSLayer {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-layer": CdsLayerDom;
  }
  interface HTMLElementEventMap {
    "cds-use-layer": CustomEvent<unknown>;
  }
}
