// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/icon/index.js";
import { Directive, Input } from "@angular/core";
import type CDSIcon from "@carbon/web-components/es/components/icon/icon.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-icon",
})
export class CdsIcon extends CarbonElement<CDSIcon> {
  @Input() set class(value: string) {
    this.set("class", value);
  }
  @Input() set icon(value: unknown) {
    this.set("icon", value);
  }
  @Input() set size(value: number) {
    this.set("size", value);
  }
}

interface CdsIconDom extends CDSIcon {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-icon": CdsIconDom;
  }
}
