// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/coachmark/index.js";
import { Directive, Input } from "@angular/core";
import type CDSCoachmark from "@carbon/web-components/es/components/coachmark/coachmark.js";
import type CDSCoachmarkBeacon from "@carbon/web-components/es/components/coachmark/coachmark-beacon/coachmark-beacon.js";
import type CDSCoachmarkBody from "@carbon/web-components/es/components/coachmark/coachmark-body.js";
import type CDSCoachmarkHeader from "@carbon/web-components/es/components/coachmark/coachmark-header.js";
import type CDSCoachmarkTagline from "@carbon/web-components/es/components/coachmark/coachmark-tagline/coachmark-tagline.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-coachmark-opened, cds-coachmark-closed. */
@Directive({
  selector: "cds-coachmark",
})
export class CdsCoachmark extends CarbonElement<CDSCoachmark> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set caret(value: boolean) {
    this.set("caret", value);
  }
  @Input() set dragAriaLabel(value: string) {
    this.set("dragAriaLabel", value);
  }
  @Input({ transform: flag }) set dropShadow(value: boolean) {
    this.set("dropShadow", value);
  }
  @Input({ transform: flag }) set floating(value: boolean) {
    this.set("floating", value);
  }
  @Input({ transform: flag }) set highContrast(value: boolean) {
    this.set("highContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set position(value: undefined | { x: number; y: number }) {
    this.set("position", value);
  }
  @Input() set selectorPrimaryFocus(value: string) {
    this.set("selectorPrimaryFocus", value);
  }
}

/** Events: cds-coachmark-beacon-clicked. */
@Directive({
  selector: "cds-coachmark-beacon",
})
export class CdsCoachmarkBeacon extends CarbonElement<CDSCoachmarkBeacon> {
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input() set kind(value: "default") {
    this.set("kind", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
}

@Directive({
  selector: "cds-coachmark-body",
})
export class CdsCoachmarkBody extends CarbonElement<CDSCoachmarkBody> {}

/** Events: cds-coachmark-request-close. */
@Directive({
  selector: "cds-coachmark-header",
})
export class CdsCoachmarkHeader extends CarbonElement<CDSCoachmarkHeader> {
  @Input() set closeIconDescription(value: string) {
    this.set("closeIconDescription", value);
  }
  @Input() set dragIconDescription(value: string) {
    this.set("dragIconDescription", value);
  }
}

/** Events: cds-coachmark-tagline-close, cds-coachmark-tagline-cta-click. */
@Directive({
  selector: "cds-coachmark-tagline",
})
export class CdsCoachmarkTagline extends CarbonElement<CDSCoachmarkTagline> {
  @Input() set closeIconDescription(value: string) {
    this.set("closeIconDescription", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
}

interface CdsCoachmarkDom extends CDSCoachmark {
  addEventListener: KnownEvents;
}
interface CdsCoachmarkBeaconDom extends CDSCoachmarkBeacon {
  addEventListener: KnownEvents;
}
interface CdsCoachmarkBodyDom extends CDSCoachmarkBody {
  addEventListener: KnownEvents;
}
interface CdsCoachmarkHeaderDom extends CDSCoachmarkHeader {
  addEventListener: KnownEvents;
}
interface CdsCoachmarkTaglineDom extends CDSCoachmarkTagline {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-coachmark": CdsCoachmarkDom;
    "cds-coachmark-beacon": CdsCoachmarkBeaconDom;
    "cds-coachmark-body": CdsCoachmarkBodyDom;
    "cds-coachmark-header": CdsCoachmarkHeaderDom;
    "cds-coachmark-tagline": CdsCoachmarkTaglineDom;
  }
  interface HTMLElementEventMap {
    "cds-coachmark-beacon-clicked": CustomEvent<unknown>;
    "cds-coachmark-closed": CustomEvent<unknown>;
    "cds-coachmark-opened": CustomEvent<unknown>;
    "cds-coachmark-request-close": CustomEvent<unknown>;
    "cds-coachmark-tagline-close": CustomEvent<unknown>;
    "cds-coachmark-tagline-cta-click": CustomEvent<unknown>;
  }
}
