// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/menu-button/index.js";
import { Directive, Input } from "@angular/core";
import type CDSMenuButton from "@carbon/web-components/es/components/menu-button/menu-button.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-menu-button",
})
export class CdsMenuButton extends CarbonElement<CDSMenuButton> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set kind(value: "primary" | "tertiary" | "ghost") {
    this.set("kind", value);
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
  @Input() set menuBackgroundToken(value: "layer" | "background") {
    this.set("menuBackgroundToken", value);
  }
  @Input({ transform: flag }) set menuBorder(value: boolean) {
    this.set("menuBorder", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

interface CdsMenuButtonDom extends CDSMenuButton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-menu-button": CdsMenuButtonDom;
  }
}
