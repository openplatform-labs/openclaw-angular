// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/side-panel/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSSidePanel from "@carbon/web-components/es/components/side-panel/side-panel.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-side-panel-beingclosed, cds-side-panel-closed, cds-side-panel-navigate-back. */
@Directive({
  selector: "cds-side-panel",
  host: { "(cds-side-panel-closed)": "openChange.emit(element.open)" },
})
export class CdsSidePanel extends CarbonElement<CDSSidePanel> {
  readonly openChange = output<boolean>();
  @Input({ transform: flag }) set animateTitle(value: boolean) {
    this.set("animateTitle", value);
  }
  @Input() set closeIconDescription(value: string) {
    this.set("closeIconDescription", value);
  }
  @Input() set closeIconTooltipAlignment(value: string) {
    this.set("closeIconTooltipAlignment", value);
  }
  @Input({ transform: flag }) set condensedActions(value: boolean) {
    this.set("condensedActions", value);
  }
  @Input() set currentStep(value: number) {
    this.set("currentStep", value);
  }
  @Input({ transform: flag }) set hideCloseButton(value: boolean) {
    this.set("hideCloseButton", value);
  }
  @Input({ transform: flag }) set includeOverlay(value: boolean) {
    this.set("includeOverlay", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set navigationBackIconDescription(value: string) {
    this.set("navigationBackIconDescription", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set placement(value: "right" | "left") {
    this.set("placement", value);
  }
  @Input({ transform: flag }) set preventCloseOnClickOutside(value: boolean) {
    this.set("preventCloseOnClickOutside", value);
  }
  @Input({ transform: flag }) set resizable(value: boolean) {
    this.set("resizable", value);
  }
  @Input() set selectorInitialFocus(value: string) {
    this.set("selectorInitialFocus", value);
  }
  @Input() set selectorPageContent(value: string) {
    this.set("selectorPageContent", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl" | "2xl") {
    this.set("size", value);
  }
  @Input({ transform: flag }) set slideIn(value: boolean) {
    this.set("slideIn", value);
  }
}

interface CdsSidePanelDom extends CDSSidePanel {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-side-panel": CdsSidePanelDom;
  }
  interface HTMLElementEventMap {
    "cds-side-panel-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-side-panel-closed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-side-panel-navigate-back": CustomEvent<unknown>;
  }
}
