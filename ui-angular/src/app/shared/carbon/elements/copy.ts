// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/copy/index.js";
import { Directive, Input } from "@angular/core";
import type CDSCopy from "@carbon/web-components/es/components/copy/copy.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-copy",
})
export class CdsCopy extends CarbonElement<CDSCopy> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set batchAction(value: boolean) {
    this.set("batchAction", value);
  }
  @Input() set buttonClassName(value: string) {
    this.set("buttonClassName", value);
  }
  @Input({ transform: flag }) set closeOnActivation(value: boolean) {
    this.set("closeOnActivation", value);
  }
  @Input() set dangerDescription(value: string) {
    this.set("dangerDescription", value);
  }
  @Input({ transform: flag }) set defaultOpen(value: boolean) {
    this.set("defaultOpen", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
  }
  @Input() set enterDelayMs(value: number) {
    this.set("enterDelayMs", value);
  }
  @Input() set feedback(value: string) {
    this.set("feedback", value);
  }
  @Input() set feedbackTimeout(value: number) {
    this.set("feedbackTimeout", value);
  }
  @Input({ transform: flag }) set hasMainContent(value: boolean) {
    this.set("hasMainContent", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set hreflang(value: string) {
    this.set("hreflang", value);
  }
  @Input({ transform: flag }) set isExpressive(value: boolean) {
    this.set("isExpressive", value);
  }
  @Input({ transform: flag }) set isSelected(value: boolean) {
    this.set("isSelected", value);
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
  @Input() set leaveDelayMs(value: number) {
    this.set("leaveDelayMs", value);
  }
  @Input() set linkRole(value: string) {
    this.set("linkRole", value);
  }
  @Input({ transform: flag }) set openTooltip(value: boolean) {
    this.set("openTooltip", value);
  }
  @Input() set ping(value: string) {
    this.set("ping", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input() set tooltipAlignment(value: "left" | "" | "right") {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipPosition(value: "top" | "right" | "bottom" | "left") {
    this.set("tooltipPosition", value);
  }
  @Input() set tooltipText(value: string) {
    this.set("tooltipText", value);
  }
  @Input() set type(value: "button" | "reset" | "submit") {
    this.set("type", value);
  }
}

interface CdsCopyDom extends CDSCopy {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-copy": CdsCopyDom;
  }
}
