// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/big-number/index.js";
import { Directive, Input } from "@angular/core";
import type CDSBigNumber from "@carbon/web-components/es/components/big-number/big-number.js";
import type CDSBigNumberSkeleton from "@carbon/web-components/es/components/big-number/big-number-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: label, trending-icon, icon-button. */
@Directive({
  selector: "cds-big-number",
})
export class CdsBigNumber extends CarbonElement<CDSBigNumber> {
  @Input() set fractionDigits(value: number) {
    this.set("fractionDigits", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input({ transform: flag }) set loading(value: boolean) {
    this.set("loading", value);
  }
  @Input() set locale(value: string) {
    this.set("locale", value);
  }
  @Input({ transform: flag }) set percentage(value: boolean) {
    this.set("percentage", value);
  }
  @Input() set size(value: "lg" | "xl" | "default") {
    this.set("size", value);
  }
  @Input() set total(value: number) {
    this.set("total", value);
  }
  @Input({ transform: flag }) set trending(value: boolean) {
    this.set("trending", value);
  }
  @Input({ transform: flag }) set truncate(value: boolean) {
    this.set("truncate", value);
  }
  @Input() set value(value: number) {
    this.set("value", value);
  }
}

@Directive({
  selector: "cds-big-number-skeleton",
})
export class CdsBigNumberSkeleton extends CarbonElement<CDSBigNumberSkeleton> {
  @Input() set size(value: "lg" | "xl" | "default") {
    this.set("size", value);
  }
}

interface CdsBigNumberDom extends CDSBigNumber {
  addEventListener: KnownEvents;
}
interface CdsBigNumberSkeletonDom extends CDSBigNumberSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-big-number": CdsBigNumberDom;
    "cds-big-number-skeleton": CdsBigNumberSkeletonDom;
  }
}
