// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/link/index.js";
import { Directive, Input } from "@angular/core";
import type CDSLink from "@carbon/web-components/es/components/link/link.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-link",
})
export class CdsLink extends CarbonElement<CDSLink> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set hreflang(value: string) {
    this.set("hreflang", value);
  }
  @Input({ transform: flag }) set inline(value: boolean) {
    this.set("inline", value);
  }
  @Input() set linkRole(value: string) {
    this.set("linkRole", value);
  }
  @Input() set ping(value: string) {
    this.set("ping", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set size(value: string) {
    this.set("size", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input({ transform: flag }) set visited(value: boolean) {
    this.set("visited", value);
  }
}

interface CdsLinkDom extends CDSLink {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-link": CdsLinkDom;
  }
}
