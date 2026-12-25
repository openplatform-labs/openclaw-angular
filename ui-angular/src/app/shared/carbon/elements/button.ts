// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/button/index.js";
import { Directive, Input } from "@angular/core";
import type CDSButton from "@carbon/web-components/es/components/button/button.js";
import type CDSButtonSet from "@carbon/web-components/es/components/button/button-set.js";
import type CDSButtonSetBase from "@carbon/web-components/es/components/button/button-set-base.js";
import type CDSButtonSkeleton from "@carbon/web-components/es/components/button/button-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-button",
})
export class CdsButton extends CarbonElement<CDSButton> {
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

@Directive({
  selector: "cds-button-set",
})
export class CdsButtonSet extends CarbonElement<CDSButtonSet> {
  @Input({ transform: flag }) set stacked(value: boolean) {
    this.set("stacked", value);
  }
}

@Directive({
  selector: "cds-button-set-base",
})
export class CdsButtonSetBase extends CarbonElement<CDSButtonSetBase> {}

@Directive({
  selector: "cds-button-skeleton",
})
export class CdsButtonSkeleton extends CarbonElement<CDSButtonSkeleton> {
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

interface CdsButtonDom extends CDSButton {
  addEventListener: KnownEvents;
}
interface CdsButtonSetDom extends CDSButtonSet {
  addEventListener: KnownEvents;
}
interface CdsButtonSetBaseDom extends CDSButtonSetBase {
  addEventListener: KnownEvents;
}
interface CdsButtonSkeletonDom extends CDSButtonSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-button": CdsButtonDom;
    "cds-button-set": CdsButtonSetDom;
    "cds-button-set-base": CdsButtonSetBaseDom;
    "cds-button-skeleton": CdsButtonSkeletonDom;
  }
}
