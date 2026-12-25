// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/combo-button/index.js";
import { Directive, Input } from "@angular/core";
import type CDSComboButton from "@carbon/web-components/es/components/combo-button/combo-button.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-combo-button",
})
export class CdsComboButton extends CarbonElement<CDSComboButton> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set menuAlignment(
    value:
      | "top"
      | "top-left"
      | "top-right"
      | "top-start"
      | "top-end"
      | "bottom"
      | "bottom-left"
      | "bottom-right"
      | "bottom-start"
      | "bottom-end"
      | "left"
      | "left-bottom"
      | "left-top"
      | "left-start"
      | "left-end"
      | "right"
      | "right-bottom"
      | "right-top"
      | "right-start"
      | "right-end",
  ) {
    this.set("menuAlignment", value);
  }
  @Input() set onClick(value: unknown) {
    this.set("onClick", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set tooltipAlignment(
    value:
      | "top"
      | "top-left"
      | "top-right"
      | "bottom"
      | "bottom-left"
      | "bottom-right"
      | "left"
      | "right",
  ) {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipContent(value: string) {
    this.set("tooltipContent", value);
  }
}

interface CdsComboButtonDom extends CDSComboButton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-combo-button": CdsComboButtonDom;
  }
}
