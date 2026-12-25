// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/guide-banner/index.js";
import { Directive, Input } from "@angular/core";
import type CDSGuideBanner from "@carbon/web-components/es/components/guide-banner/guide-banner.js";
import type CDSGuideBannerElement from "@carbon/web-components/es/components/guide-banner/guide-banner-element.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-guidebanner-close, cds-guidebanner-toggle. */
@Directive({
  selector: "cds-guide-banner",
})
export class CdsGuideBanner extends CarbonElement<CDSGuideBanner> {
  @Input() set collapseText(value: string) {
    this.set("collapseText", value);
  }
  @Input() set expandText(value: string) {
    this.set("expandText", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set titleText(value: string) {
    this.set("titleText", value);
  }
}

@Directive({
  selector: "cds-guide-banner-element",
})
export class CdsGuideBannerElement extends CarbonElement<CDSGuideBannerElement> {}

interface CdsGuideBannerDom extends CDSGuideBanner {
  addEventListener: KnownEvents;
}
interface CdsGuideBannerElementDom extends CDSGuideBannerElement {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-guide-banner": CdsGuideBannerDom;
    "cds-guide-banner-element": CdsGuideBannerElementDom;
  }
  interface HTMLElementEventMap {
    "cds-guidebanner-close": CustomEvent<unknown>;
    "cds-guidebanner-toggle": CustomEvent<unknown>;
  }
}
