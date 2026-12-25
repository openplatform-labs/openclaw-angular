// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/ai-label/index.js";
import { Directive, Input } from "@angular/core";
import type CDSAILabel from "@carbon/web-components/es/components/ai-label/ai-label.js";
import type CDSAILabelActionButton from "@carbon/web-components/es/components/ai-label/ai-label-action-button.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-ai-label",
})
export class CdsAiLabel extends CarbonElement<CDSAILabel> {
  @Input() set aiText(value: string) {
    this.set("aiText", value);
  }
  @Input() set aiTextLabel(value: string) {
    this.set("aiTextLabel", value);
  }
  @Input() set alignment(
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
    this.set("alignment", value);
  }
  @Input() set alignmentAxisOffset(value: number) {
    this.set("alignmentAxisOffset", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input() set buttonLabel(value: string) {
    this.set("buttonLabel", value);
  }
  @Input({ transform: flag }) set defaultOpen(value: boolean) {
    this.set("defaultOpen", value);
  }
  @Input() set kind(value: "" | "inline") {
    this.set("kind", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set previousValue(value: unknown) {
    this.set("previousValue", value);
  }
  @Input({ transform: flag }) set revertActive(value: boolean) {
    this.set("revertActive", value);
  }
  @Input() set revertLabel(value: string) {
    this.set("revertLabel", value);
  }
  @Input() set size(value: "mini" | "2xs" | "xs" | "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-ai-label-action-button",
})
export class CdsAiLabelActionButton extends CarbonElement<CDSAILabelActionButton> {
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set batchAction(value: boolean) {
    this.set("batchAction", value);
  }
  @Input() set buttonClassName(value: string) {
    this.set("buttonClassName", value);
  }
  @Input() set dangerDescription(value: string) {
    this.set("dangerDescription", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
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
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl" | "2xl") {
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

interface CdsAiLabelDom extends CDSAILabel {
  addEventListener: KnownEvents;
}
interface CdsAiLabelActionButtonDom extends CDSAILabelActionButton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-ai-label": CdsAiLabelDom;
    "cds-ai-label-action-button": CdsAiLabelActionButtonDom;
  }
}
