// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/tooltip/index.js";
import { Directive, Input } from "@angular/core";
import type CDSDefinitionTooltip from "@carbon/web-components/es/components/tooltip/definition-tooltip.js";
import type CDSTooltip from "@carbon/web-components/es/components/tooltip/tooltip.js";
import type CDSTooltipContent from "@carbon/web-components/es/components/tooltip/tooltip-content.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-definition-tooltip",
})
export class CdsDefinitionTooltip extends CarbonElement<CDSDefinitionTooltip> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set defaultOpen(value: boolean) {
    this.set("defaultOpen", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set openOnHover(value: boolean) {
    this.set("openOnHover", value);
  }
}

/** Events: cds-popover-beingclosed, cds-popover-closed. */
@Directive({
  selector: "cds-tooltip",
})
export class CdsTooltip extends CarbonElement<CDSTooltip> {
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
  @Input({ transform: flag }) set closeOnActivation(value: boolean) {
    this.set("closeOnActivation", value);
  }
  @Input({ transform: flag }) set dataTable(value: boolean) {
    this.set("dataTable", value);
  }
  @Input({ transform: flag }) set defaultOpen(value: boolean) {
    this.set("defaultOpen", value);
  }
  @Input({ transform: flag }) set dropShadow(value: boolean) {
    this.set("dropShadow", value);
  }
  @Input() set enterDelayMs(value: number) {
    this.set("enterDelayMs", value);
  }
  @Input({ transform: flag }) set highContrast(value: boolean) {
    this.set("highContrast", value);
  }
  @Input({ transform: flag }) set keyboardOnly(value: boolean) {
    this.set("keyboardOnly", value);
  }
  @Input() set leaveDelayMs(value: number) {
    this.set("leaveDelayMs", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set size(value: boolean) {
    this.set("size", value);
  }
  @Input({ transform: flag }) set tabTip(value: boolean) {
    this.set("tabTip", value);
  }
  @Input() set timeoutId(value: number) {
    this.set("timeoutId", value);
  }
  @Input({ transform: flag }) set toolbarAction(value: boolean) {
    this.set("toolbarAction", value);
  }
}

@Directive({
  selector: "cds-tooltip-content",
})
export class CdsTooltipContent extends CarbonElement<CDSTooltipContent> {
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

interface CdsDefinitionTooltipDom extends CDSDefinitionTooltip {
  addEventListener: KnownEvents;
}
interface CdsTooltipDom extends CDSTooltip {
  addEventListener: KnownEvents;
}
interface CdsTooltipContentDom extends CDSTooltipContent {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-definition-tooltip": CdsDefinitionTooltipDom;
    "cds-tooltip": CdsTooltipDom;
    "cds-tooltip-content": CdsTooltipContentDom;
  }
  interface HTMLElementEventMap {
    "cds-popover-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-popover-closed": CustomEvent<unknown>;
  }
}
