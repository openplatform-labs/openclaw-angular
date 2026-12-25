// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/menu/index.js";
import { Directive, Input } from "@angular/core";
import type CDSMenu from "@carbon/web-components/es/components/menu/menu.js";
import type CDSmenuItem from "@carbon/web-components/es/components/menu/menu-item.js";
import type CDSmenuItemDivider from "@carbon/web-components/es/components/menu/menu-item-divider.js";
import type CDSmenuItemGroup from "@carbon/web-components/es/components/menu/menu-item-group.js";
import type CDSmenuItemRadioGroup from "@carbon/web-components/es/components/menu/menu-item-radio-group.js";
import type CDSmenuItemSelectable from "@carbon/web-components/es/components/menu/menu-item-selectable.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-menu-opened, cds-menu-closed. */
@Directive({
  selector: "cds-menu",
})
export class CdsMenu extends CarbonElement<CDSMenu> {
  @Input() set actionButtonWidth(value: unknown) {
    this.set("actionButtonWidth", value);
  }
  @Input() set activeitems(value: unknown) {
    this.set("activeitems", value);
  }
  @Input() set backgroundToken(value: "layer" | "background") {
    this.set("backgroundToken", value);
  }
  @Input({ transform: flag }) set border(value: boolean) {
    this.set("border", value);
  }
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input() set direction(value: string) {
    this.set("direction", value);
  }
  @Input() set dispatchCloseEvent(value: unknown) {
    this.set("dispatchCloseEvent", value);
  }
  @Input() set focusreturn(value: unknown) {
    this.set("focusreturn", value);
  }
  @Input({ transform: flag }) set isChild(value: boolean) {
    this.set("isChild", value);
  }
  @Input({ transform: flag }) set isRoot(value: boolean) {
    this.set("isRoot", value);
  }
  @Input({ transform: flag }) set isRtl(value: boolean) {
    this.set("isRtl", value);
  }
  @Input() set items(value: Element[]) {
    this.set("items", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set menuAlignment(value: string) {
    this.set("menuAlignment", value);
  }
  @Input() set mode(value: unknown) {
    this.set("mode", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set position(value: number[]) {
    this.set("position", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set x(value: number | number[]) {
    this.set("x", value);
  }
  @Input() set y(value: number | number[]) {
    this.set("y", value);
  }
}

/** Events: cds-menu-close-root-request. */
@Directive({
  selector: "cds-menu-item",
})
export class CdsMenuItem extends CarbonElement<CDSmenuItem> {
  @Input() set boundaries(value: { x: number | [number, number]; y: number | [number, number] }) {
    this.set("boundaries", value);
  }
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input() set dangerDescription(value: string) {
    this.set("dangerDescription", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hasSubmenu(value: boolean) {
    this.set("hasSubmenu", value);
  }
  @Input() set hoverIntentTimeout(value: unknown) {
    this.set("hoverIntentTimeout", value);
  }
  @Input({ transform: flag }) set isRtl(value: boolean) {
    this.set("isRtl", value);
  }
  @Input() set kind(value: "default" | "danger") {
    this.set("kind", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set shortcut(value: string) {
    this.set("shortcut", value);
  }
  @Input() set submenuEntry(value: unknown) {
    this.set("submenuEntry", value);
  }
  @Input({ transform: flag }) set submenuOpen(value: boolean) {
    this.set("submenuOpen", value);
  }
}

@Directive({
  selector: "cds-menu-item-divider",
})
export class CdsMenuItemDivider extends CarbonElement<CDSmenuItemDivider> {}

@Directive({
  selector: "cds-menu-item-group",
})
export class CdsMenuItemGroup extends CarbonElement<CDSmenuItemGroup> {
  @Input() set label(value: string) {
    this.set("label", value);
  }
}

/** Events: cds-item-changed. */
@Directive({
  selector: "cds-menu-item-radio-group",
})
export class CdsMenuItemRadioGroup extends CarbonElement<CDSmenuItemRadioGroup> {
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input() set items(value: never[]) {
    this.set("items", value);
  }
  @Input() set itemToString(value: undefined | ((item: (string | number)[]) => string)) {
    this.set("itemToString", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set selectedItem(value: string) {
    this.set("selectedItem", value);
  }
}

/** Events: cds-item-changed. */
@Directive({
  selector: "cds-menu-item-selectable",
})
export class CdsMenuItemSelectable extends CarbonElement<CDSmenuItemSelectable> {
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set renderIcon(value: undefined | (() => void)) {
    this.set("renderIcon", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set shortcut(value: unknown) {
    this.set("shortcut", value);
  }
}

interface CdsMenuDom extends CDSMenu {
  addEventListener: KnownEvents;
}
interface CdsMenuItemDom extends CDSmenuItem {
  addEventListener: KnownEvents;
}
interface CdsMenuItemDividerDom extends CDSmenuItemDivider {
  addEventListener: KnownEvents;
}
interface CdsMenuItemGroupDom extends CDSmenuItemGroup {
  addEventListener: KnownEvents;
}
interface CdsMenuItemRadioGroupDom extends CDSmenuItemRadioGroup {
  addEventListener: KnownEvents;
}
interface CdsMenuItemSelectableDom extends CDSmenuItemSelectable {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-menu": CdsMenuDom;
    "cds-menu-item": CdsMenuItemDom;
    "cds-menu-item-divider": CdsMenuItemDividerDom;
    "cds-menu-item-group": CdsMenuItemGroupDom;
    "cds-menu-item-radio-group": CdsMenuItemRadioGroupDom;
    "cds-menu-item-selectable": CdsMenuItemSelectableDom;
  }
  interface HTMLElementEventMap {
    "cds-item-changed": CustomEvent<unknown>;
    "cds-menu-close-root-request": CustomEvent<unknown>;
    "cds-menu-closed": CustomEvent<unknown>;
    "cds-menu-opened": CustomEvent<unknown>;
  }
}
