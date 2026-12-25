// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/copy-button/index.js";
import { Directive, Input } from "@angular/core";
import type CDSCopyButton from "@carbon/web-components/es/components/copy-button/copy-button.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-copy-button",
})
export class CdsCopyButton extends CarbonElement<CDSCopyButton> {
  @Input() set align(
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
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoAlign(value: boolean) {
    this.set("autoAlign", value);
  }
  @Input() set buttonClassName(value: string) {
    this.set("buttonClassName", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set feedback(value: string) {
    this.set("feedback", value);
  }
  @Input() set feedbackTimeout(value: number) {
    this.set("feedbackTimeout", value);
  }
  @Input() set iconDescription(value: string) {
    this.set("iconDescription", value);
  }
  @Input() set kind(
    value:
      | "primary"
      | "secondary"
      | "tertiary"
      | "ghost"
      | "danger"
      | "danger-primary"
      | "danger-tertiary"
      | "danger-ghost",
  ) {
    this.set("kind", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

interface CdsCopyButtonDom extends CDSCopyButton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-copy-button": CdsCopyButtonDom;
  }
}
