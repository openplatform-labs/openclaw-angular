// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/card/index.js";
import { Directive, Input } from "@angular/core";
import type CDSCard from "@carbon/web-components/es/components/card/card.js";
import type CDSCardAction from "@carbon/web-components/es/components/card/card-action.js";
import type CDSCardActions from "@carbon/web-components/es/components/card/card-actions.js";
import type CDSCardBody from "@carbon/web-components/es/components/card/card-body.js";
import type CDSCardFooter from "@carbon/web-components/es/components/card/card-footer.js";
import type CDSCardHeader from "@carbon/web-components/es/components/card/card-header.js";
import type CDSCardMedia from "@carbon/web-components/es/components/card/card-media.js";
import type CDSCardTitle from "@carbon/web-components/es/components/card/card-title.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: footer-icon. */
@Directive({
  selector: "cds-card",
})
export class CdsCard extends CarbonElement<CDSCard> {
  @Input() set ariaLabelledby(value: string) {
    this.set("ariaLabelledby", value);
  }
  @Input() set cardContext(value: unknown) {
    this.set("cardContext", value);
  }
  @Input({ transform: flag }) set clickable(value: boolean) {
    this.set("clickable", value);
  }
  @Input() set density(value: "productive" | "expressive") {
    this.set("density", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
  }
  @Input({ transform: flag }) set horizontal(value: boolean) {
    this.set("horizontal", value);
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
  @Input() set mediaPosition(value: "start" | "end") {
    this.set("mediaPosition", value);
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

@Directive({
  selector: "cds-card-action",
})
export class CdsCardAction extends CarbonElement<CDSCardAction> {
  @Input() set label(value: string) {
    this.set("label", value);
  }
}

@Directive({
  selector: "cds-card-actions",
})
export class CdsCardActions extends CarbonElement<CDSCardActions> {
  @Input() set overflowMenuLabel(value: string) {
    this.set("overflowMenuLabel", value);
  }
}

@Directive({
  selector: "cds-card-body",
})
export class CdsCardBody extends CarbonElement<CDSCardBody> {
  @Input({ transform: flag }) set isFlush(value: boolean) {
    this.set("isFlush", value);
  }
}

@Directive({
  selector: "cds-card-footer",
})
export class CdsCardFooter extends CarbonElement<CDSCardFooter> {}

/** Slots: header-media, actions, decorator. Events: cds-card-header-ai-label-change. */
@Directive({
  selector: "cds-card-header",
})
export class CdsCardHeader extends CarbonElement<CDSCardHeader> {}

@Directive({
  selector: "cds-card-media",
})
export class CdsCardMedia extends CarbonElement<CDSCardMedia> {
  @Input() set mediaWidth(value: string) {
    this.set("mediaWidth", value);
  }
  @Input() set ratio(value: string) {
    this.set("ratio", value);
  }
}

/** Slots: title-media, label, title-start, title-end, description. */
@Directive({
  selector: "cds-card-title",
})
export class CdsCardTitle extends CarbonElement<CDSCardTitle> {
  @Input() set description(value: string) {
    this.set("description", value);
  }
  @Input() set descriptionTruncate(value: null | string) {
    this.set("descriptionTruncate", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set labelTruncate(value: null | string) {
    this.set("labelTruncate", value);
  }
  @Input() set maxWidth(value: string) {
    this.set("maxWidth", value);
  }
  @Input() set titleLevel(value: "h1" | "h2" | "h3" | "h4" | "h5" | "h6") {
    this.set("titleLevel", value);
  }
  @Input() set titleTruncate(value: null | string) {
    this.set("titleTruncate", value);
  }
}

interface CdsCardDom extends CDSCard {
  addEventListener: KnownEvents;
}
interface CdsCardActionDom extends CDSCardAction {
  addEventListener: KnownEvents;
}
interface CdsCardActionsDom extends CDSCardActions {
  addEventListener: KnownEvents;
}
interface CdsCardBodyDom extends CDSCardBody {
  addEventListener: KnownEvents;
}
interface CdsCardFooterDom extends CDSCardFooter {
  addEventListener: KnownEvents;
}
interface CdsCardHeaderDom extends CDSCardHeader {
  addEventListener: KnownEvents;
}
interface CdsCardMediaDom extends CDSCardMedia {
  addEventListener: KnownEvents;
}
interface CdsCardTitleDom extends CDSCardTitle {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-card": CdsCardDom;
    "cds-card-action": CdsCardActionDom;
    "cds-card-actions": CdsCardActionsDom;
    "cds-card-body": CdsCardBodyDom;
    "cds-card-footer": CdsCardFooterDom;
    "cds-card-header": CdsCardHeaderDom;
    "cds-card-media": CdsCardMediaDom;
    "cds-card-title": CdsCardTitleDom;
  }
  interface HTMLElementEventMap {
    "cds-card-header-ai-label-change": CustomEvent<unknown>;
  }
}
