// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/accordion/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSAccordion from "@carbon/web-components/es/components/accordion/accordion.js";
import type CDSAccordionItem from "@carbon/web-components/es/components/accordion/accordion-item.js";
import type CDSAccordionItemSkeleton from "@carbon/web-components/es/components/accordion/accordion-item-skeleton.js";
import type CDSAccordionSkeleton from "@carbon/web-components/es/components/accordion/accordion-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-accordion",
})
export class CdsAccordion extends CarbonElement<CDSAccordion> {
  @Input() set alignment(value: "start" | "END") {
    this.set("alignment", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set isFlush(value: boolean) {
    this.set("isFlush", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

/** Events: cds-accordion-item-beingtoggled, cds-accordion-item-toggled. */
@Directive({
  selector: "cds-accordion-item",
  host: { "(cds-accordion-item-toggled)": "openChange.emit(element.open)" },
})
export class CdsAccordionItem extends CarbonElement<CDSAccordionItem> {
  readonly openChange = output<boolean>();
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
}

@Directive({
  selector: "cds-accordion-item-skeleton",
})
export class CdsAccordionItemSkeleton extends CarbonElement<CDSAccordionItemSkeleton> {}

@Directive({
  selector: "cds-accordion-skeleton",
})
export class CdsAccordionSkeleton extends CarbonElement<CDSAccordionSkeleton> {
  @Input() set alignment(value: "start" | "END") {
    this.set("alignment", value);
  }
  @Input() set count(value: number) {
    this.set("count", value);
  }
  @Input({ transform: flag }) set isFlush(value: boolean) {
    this.set("isFlush", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
}

interface CdsAccordionDom extends CDSAccordion {
  addEventListener: KnownEvents;
}
interface CdsAccordionItemDom extends CDSAccordionItem {
  addEventListener: KnownEvents;
}
interface CdsAccordionItemSkeletonDom extends CDSAccordionItemSkeleton {
  addEventListener: KnownEvents;
}
interface CdsAccordionSkeletonDom extends CDSAccordionSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-accordion": CdsAccordionDom;
    "cds-accordion-item": CdsAccordionItemDom;
    "cds-accordion-item-skeleton": CdsAccordionItemSkeletonDom;
    "cds-accordion-skeleton": CdsAccordionSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-accordion-item-beingtoggled": CustomEvent<{ open: boolean }>;
    "cds-accordion-item-toggled": CustomEvent<{ open: boolean }>;
  }
}
