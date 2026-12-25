// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/ui-shell/index.js";
import { Directive, Input } from "@angular/core";
import type CDSHeader from "@carbon/web-components/es/components/ui-shell/header.js";
import type CDSHeaderGlobalAction from "@carbon/web-components/es/components/ui-shell/header-global-action.js";
import type CDSHeaderMenu from "@carbon/web-components/es/components/ui-shell/header-menu.js";
import type CDSHeaderMenuButton from "@carbon/web-components/es/components/ui-shell/header-menu-button.js";
import type CDSHeaderMenuItem from "@carbon/web-components/es/components/ui-shell/header-menu-item.js";
import type CDSHeaderName from "@carbon/web-components/es/components/ui-shell/header-name.js";
import type CDSHeaderNav from "@carbon/web-components/es/components/ui-shell/header-nav.js";
import type CDSHeaderNavItem from "@carbon/web-components/es/components/ui-shell/header-nav-item.js";
import type CDSHeaderPanel from "@carbon/web-components/es/components/ui-shell/header-panel.js";
import type CDSHeaderSideNavItems from "@carbon/web-components/es/components/ui-shell/header-side-nav-items.js";
import type CDSSideNav from "@carbon/web-components/es/components/ui-shell/side-nav.js";
import type CDSSideNavDivider from "@carbon/web-components/es/components/ui-shell/side-nav-divider.js";
import type CDSSideNavItems from "@carbon/web-components/es/components/ui-shell/side-nav-items.js";
import type CDSSideNavLink from "@carbon/web-components/es/components/ui-shell/side-nav-link.js";
import type CDSSideNavMenu from "@carbon/web-components/es/components/ui-shell/side-nav-menu.js";
import type CDSSideNavMenuItem from "@carbon/web-components/es/components/ui-shell/side-nav-menu-item.js";
import type CDSSwitcher from "@carbon/web-components/es/components/ui-shell/switcher.js";
import type CDSSwitcherDivider from "@carbon/web-components/es/components/ui-shell/switcher-divider.js";
import type CDSSwitcherItem from "@carbon/web-components/es/components/ui-shell/switcher-item.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-header",
})
export class CdsHeader extends CarbonElement<CDSHeader> {}

@Directive({
  selector: "cds-header-global-action",
})
export class CdsHeaderGlobalAction extends CarbonElement<CDSHeaderGlobalAction> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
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
  @Input() set buttonLabelActive(value: unknown) {
    this.set("buttonLabelActive", value);
  }
  @Input() set buttonLabelInactive(value: unknown) {
    this.set("buttonLabelInactive", value);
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
  @Input() set panelId(value: string) {
    this.set("panelId", value);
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
  selector: "cds-header-menu",
})
export class CdsHeaderMenu extends CarbonElement<CDSHeaderMenu> {
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set isActive(value: boolean) {
    this.set("isActive", value);
  }
  @Input() set menuLabel(value: string) {
    this.set("menuLabel", value);
  }
  @Input() set triggerContent(value: string) {
    this.set("triggerContent", value);
  }
}

/** Events: cds-header-menu-button-toggled. */
@Directive({
  selector: "cds-header-menu-button",
})
export class CdsHeaderMenuButton extends CarbonElement<CDSHeaderMenuButton> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input() set buttonLabelActive(value: string) {
    this.set("buttonLabelActive", value);
  }
  @Input() set buttonLabelInactive(value: string) {
    this.set("buttonLabelInactive", value);
  }
  @Input() set collapseMode(value: "fixed" | "rail" | "responsive") {
    this.set("collapseMode", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set isNotChildOfHeader(value: boolean) {
    this.set("isNotChildOfHeader", value);
  }
}

@Directive({
  selector: "cds-header-menu-item",
})
export class CdsHeaderMenuItem extends CarbonElement<CDSHeaderMenuItem> {
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input({ transform: flag }) set isActive(value: boolean) {
    this.set("isActive", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
}

@Directive({
  selector: "cds-header-name",
})
export class CdsHeaderName extends CarbonElement<CDSHeaderName> {
  @Input() set href(value: string) {
    this.set("href", value);
  }
}

@Directive({
  selector: "cds-header-nav",
})
export class CdsHeaderNav extends CarbonElement<CDSHeaderNav> {
  @Input() set menuBarLabel(value: string) {
    this.set("menuBarLabel", value);
  }
}

@Directive({
  selector: "cds-header-nav-item",
})
export class CdsHeaderNavItem extends CarbonElement<CDSHeaderNavItem> {
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input({ transform: flag }) set isActive(value: boolean) {
    this.set("isActive", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
}

@Directive({
  selector: "cds-header-panel",
})
export class CdsHeaderPanel extends CarbonElement<CDSHeaderPanel> {
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
}

@Directive({
  selector: "cds-header-side-nav-items",
})
export class CdsHeaderSideNavItems extends CarbonElement<CDSHeaderSideNavItems> {
  @Input({ transform: flag }) set hasDivider(value: boolean) {
    this.set("hasDivider", value);
  }
}

/** Events: cds-header-menu-button-toggled. */
@Directive({
  selector: "cds-side-nav",
})
export class CdsSideNav extends CarbonElement<CDSSideNav> {
  @Input() set collapseMode(value: "fixed" | "rail" | "responsive") {
    this.set("collapseMode", value);
  }
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set isNotChildOfHeader(value: boolean) {
    this.set("isNotChildOfHeader", value);
  }
  @Input({ transform: flag }) set isNotPersistent(value: boolean) {
    this.set("isNotPersistent", value);
  }
}

@Directive({
  selector: "cds-side-nav-divider",
})
export class CdsSideNavDivider extends CarbonElement<CDSSideNavDivider> {}

@Directive({
  selector: "cds-side-nav-items",
})
export class CdsSideNavItems extends CarbonElement<CDSSideNavItems> {}

/** Slots: link, title, title-icon-container. */
@Directive({
  selector: "cds-side-nav-link",
})
export class CdsSideNavLink extends CarbonElement<CDSSideNavLink> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input() set as(value: "a" | "button") {
    this.set("as", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input({ transform: flag }) set large(value: boolean) {
    this.set("large", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
}

/** Slots: title-icon. Events: cds-side-nav-menu-beingtoggled, cds-side-nav-menu-toggled. */
@Directive({
  selector: "cds-side-nav-menu",
})
export class CdsSideNavMenu extends CarbonElement<CDSSideNavMenu> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set forceCollapsed(value: boolean) {
    this.set("forceCollapsed", value);
  }
  @Input({ transform: flag }) set large(value: boolean) {
    this.set("large", value);
  }
}

@Directive({
  selector: "cds-side-nav-menu-item",
})
export class CdsSideNavMenuItem extends CarbonElement<CDSSideNavMenuItem> {
  @Input({ transform: flag }) set active(value: boolean) {
    this.set("active", value);
  }
  @Input() set as(value: "a" | "button") {
    this.set("as", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
}

@Directive({
  selector: "cds-switcher",
})
export class CdsSwitcher extends CarbonElement<CDSSwitcher> {
  @Input() set ariaLabelledBy(value: string) {
    this.set("ariaLabelledBy", value);
  }
}

@Directive({
  selector: "cds-switcher-divider",
})
export class CdsSwitcherDivider extends CarbonElement<CDSSwitcherDivider> {}

@Directive({
  selector: "cds-switcher-item",
})
export class CdsSwitcherItem extends CarbonElement<CDSSwitcherItem> {
  @Input() set ariaLabelledBy(value: string) {
    this.set("ariaLabelledBy", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
}

interface CdsHeaderDom extends CDSHeader {
  addEventListener: KnownEvents;
}
interface CdsHeaderGlobalActionDom extends CDSHeaderGlobalAction {
  addEventListener: KnownEvents;
}
interface CdsHeaderMenuDom extends CDSHeaderMenu {
  addEventListener: KnownEvents;
}
interface CdsHeaderMenuButtonDom extends CDSHeaderMenuButton {
  addEventListener: KnownEvents;
}
interface CdsHeaderMenuItemDom extends CDSHeaderMenuItem {
  addEventListener: KnownEvents;
}
interface CdsHeaderNameDom extends CDSHeaderName {
  addEventListener: KnownEvents;
}
interface CdsHeaderNavDom extends CDSHeaderNav {
  addEventListener: KnownEvents;
}
interface CdsHeaderNavItemDom extends CDSHeaderNavItem {
  addEventListener: KnownEvents;
}
interface CdsHeaderPanelDom extends CDSHeaderPanel {
  addEventListener: KnownEvents;
}
interface CdsHeaderSideNavItemsDom extends CDSHeaderSideNavItems {
  addEventListener: KnownEvents;
}
interface CdsSideNavDom extends CDSSideNav {
  addEventListener: KnownEvents;
}
interface CdsSideNavDividerDom extends CDSSideNavDivider {
  addEventListener: KnownEvents;
}
interface CdsSideNavItemsDom extends CDSSideNavItems {
  addEventListener: KnownEvents;
}
interface CdsSideNavLinkDom extends CDSSideNavLink {
  addEventListener: KnownEvents;
}
interface CdsSideNavMenuDom extends CDSSideNavMenu {
  addEventListener: KnownEvents;
}
interface CdsSideNavMenuItemDom extends CDSSideNavMenuItem {
  addEventListener: KnownEvents;
}
interface CdsSwitcherDom extends CDSSwitcher {
  addEventListener: KnownEvents;
}
interface CdsSwitcherDividerDom extends CDSSwitcherDivider {
  addEventListener: KnownEvents;
}
interface CdsSwitcherItemDom extends CDSSwitcherItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-header": CdsHeaderDom;
    "cds-header-global-action": CdsHeaderGlobalActionDom;
    "cds-header-menu": CdsHeaderMenuDom;
    "cds-header-menu-button": CdsHeaderMenuButtonDom;
    "cds-header-menu-item": CdsHeaderMenuItemDom;
    "cds-header-name": CdsHeaderNameDom;
    "cds-header-nav": CdsHeaderNavDom;
    "cds-header-nav-item": CdsHeaderNavItemDom;
    "cds-header-panel": CdsHeaderPanelDom;
    "cds-header-side-nav-items": CdsHeaderSideNavItemsDom;
    "cds-side-nav": CdsSideNavDom;
    "cds-side-nav-divider": CdsSideNavDividerDom;
    "cds-side-nav-items": CdsSideNavItemsDom;
    "cds-side-nav-link": CdsSideNavLinkDom;
    "cds-side-nav-menu": CdsSideNavMenuDom;
    "cds-side-nav-menu-item": CdsSideNavMenuItemDom;
    "cds-switcher": CdsSwitcherDom;
    "cds-switcher-divider": CdsSwitcherDividerDom;
    "cds-switcher-item": CdsSwitcherItemDom;
  }
  interface HTMLElementEventMap {
    "cds-header-menu-button-toggled": CustomEvent<unknown>;
    "cds-side-nav-menu-beingtoggled": CustomEvent<unknown>;
    "cds-side-nav-menu-toggled": CustomEvent<unknown>;
  }
}
