// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/popover/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSPopover from "@carbon/web-components/es/components/popover/popover.js";
import type CDSPopoverContent from "@carbon/web-components/es/components/popover/popover-content.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-popover-beingclosed, cds-popover-closed. */
@Directive({
  selector: "cds-popover",
  host: { "(cds-popover-closed)": "openChange.emit(element.open)" },
})
export class CdsPopover extends CarbonElement<CDSPopover> {
  readonly openChange = output<boolean>();
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input() set alignmentAxisOffset(value: number) {
    this.set("alignmentAxisOffset", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set autoAlignBoundary(value: string) {
    this.set("autoAlignBoundary", value);
  }
  @Input() set backgroundToken(value: "layer" | "background") {
    this.set("backgroundToken", value);
  }
  @Input({ transform: flag }) set border(value: boolean) {
    this.set("border", value);
  }
  @Input({ transform: flag }) set dropShadow(value: boolean) {
    this.set("dropShadow", value);
  }
  @Input({ transform: flag }) set highContrast(value: boolean) {
    this.set("highContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set tabTip(value: boolean) {
    this.set("tabTip", value);
  }
}

@Directive({
  selector: "cds-popover-content",
})
export class CdsPopoverContent extends CarbonElement<CDSPopoverContent> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set backgroundToken(value: "layer" | "background") {
    this.set("backgroundToken", value);
  }
  @Input({ transform: flag }) set border(value: boolean) {
    this.set("border", value);
  }
  @Input({ transform: flag }) set caret(value: boolean) {
    this.set("caret", value);
  }
  @Input({ transform: flag }) set dropShadow(value: boolean) {
    this.set("dropShadow", value);
  }
  @Input({ transform: flag }) set highContrast(value: boolean) {
    this.set("highContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set tabTip(value: boolean) {
    this.set("tabTip", value);
  }
}

interface CdsPopoverDom extends CDSPopover {
  addEventListener: KnownEvents;
}
interface CdsPopoverContentDom extends CDSPopoverContent {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-popover": CdsPopoverDom;
    "cds-popover-content": CdsPopoverContentDom;
  }
  interface HTMLElementEventMap {
    "cds-popover-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-popover-closed": CustomEvent<unknown>;
  }
}
