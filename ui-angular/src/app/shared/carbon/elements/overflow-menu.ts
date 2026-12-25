// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/overflow-menu/index.js";
import { Directive, Input } from "@angular/core";
import type CDSOverflowMenu from "@carbon/web-components/es/components/overflow-menu/overflow-menu.js";
import type CDSOverflowMenuBody from "@carbon/web-components/es/components/overflow-menu/overflow-menu-body.js";
import type CDSOverflowMenuItem from "@carbon/web-components/es/components/overflow-menu/overflow-menu-item.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: icon. */
@Directive({
  selector: "cds-overflow-menu",
})
export class CdsOverflowMenu extends CarbonElement<CDSOverflowMenu> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set batchAction(value: boolean) {
    this.set("batchAction", value);
  }
  @Input({ transform: flag }) set breadcrumb(value: boolean) {
    this.set("breadcrumb", value);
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
  @Input({ transform: flag }) set dataTable(value: boolean) {
    this.set("dataTable", value);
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
  @Input({ transform: flag }) set enableV12Overflowmenu(value: boolean) {
    this.set("enableV12Overflowmenu", value);
  }
  @Input() set enterDelayMs(value: number) {
    this.set("enterDelayMs", value);
  }
  @Input({ transform: flag }) set flipped(value: boolean) {
    this.set("flipped", value);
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
  @Input() set index(value: number) {
    this.set("index", value);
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
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set leaveDelayMs(value: number) {
    this.set("leaveDelayMs", value);
  }
  @Input() set linkRole(value: string) {
    this.set("linkRole", value);
  }
  @Input() set menuAlignment(value: string) {
    this.set("menuAlignment", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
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
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input({ transform: flag }) set toolbarAction(value: boolean) {
    this.set("toolbarAction", value);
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
  selector: "cds-overflow-menu-body",
})
export class CdsOverflowMenuBody extends CarbonElement<CDSOverflowMenuBody> {
  @Input() set direction(value: "top" | "bottom" | "left" | "right") {
    this.set("direction", value);
  }
  @Input({ transform: flag }) set flipped(value: boolean) {
    this.set("flipped", value);
  }
  @Input() set menuOffset(value: unknown) {
    this.set("menuOffset", value);
  }
  @Input() set menuOffsetFlip(value: unknown) {
    this.set("menuOffsetFlip", value);
  }
  @Input() set selected(value: unknown) {
    this.set("selected", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

/** Events: cds-overflow-menu-item-clicked. */
@Directive({
  selector: "cds-overflow-menu-item",
})
export class CdsOverflowMenuItem extends CarbonElement<CDSOverflowMenuItem> {
  @Input({ transform: flag }) set danger(value: boolean) {
    this.set("danger", value);
  }
  @Input() set dangerDescription(value: string) {
    this.set("dangerDescription", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set divider(value: boolean) {
    this.set("divider", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

interface CdsOverflowMenuDom extends CDSOverflowMenu {
  addEventListener: KnownEvents;
}
interface CdsOverflowMenuBodyDom extends CDSOverflowMenuBody {
  addEventListener: KnownEvents;
}
interface CdsOverflowMenuItemDom extends CDSOverflowMenuItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-overflow-menu": CdsOverflowMenuDom;
    "cds-overflow-menu-body": CdsOverflowMenuBodyDom;
    "cds-overflow-menu-item": CdsOverflowMenuItemDom;
  }
  interface HTMLElementEventMap {
    "cds-overflow-menu-item-clicked": CustomEvent<unknown>;
  }
}
