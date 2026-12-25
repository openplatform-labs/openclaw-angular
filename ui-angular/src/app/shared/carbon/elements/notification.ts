// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/notification/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSActionableNotification from "@carbon/web-components/es/components/notification/actionable-notification.js";
import type CDSActionableNotificationButton from "@carbon/web-components/es/components/notification/actionable-notification-button.js";
import type CDSCalloutNotification from "@carbon/web-components/es/components/notification/callout-notification.js";
import type CDSInlineNotification from "@carbon/web-components/es/components/notification/inline-notification.js";
import type CDSToastNotification from "@carbon/web-components/es/components/notification/toast-notification.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: subtitle, title. Events: cds-notification-beingclosed, cds-notification-closed. */
@Directive({
  selector: "cds-actionable-notification",
  host: { "(cds-notification-closed)": "openChange.emit(element.open)" },
})
export class CdsActionableNotification extends CarbonElement<CDSActionableNotification> {
  readonly openChange = output<boolean>();
  @Input() set actionButtonLabel(value: string) {
    this.set("actionButtonLabel", value);
  }
  @Input() set caption(value: string) {
    this.set("caption", value);
  }
  @Input({ transform: flag }) set closeOnEscape(value: boolean) {
    this.set("closeOnEscape", value);
  }
  @Input({ transform: flag }) set hasFocus(value: boolean) {
    this.set("hasFocus", value);
  }
  @Input({ transform: flag }) set hideCloseButton(value: boolean) {
    this.set("hideCloseButton", value);
  }
  @Input({ transform: flag }) set inline(value: boolean) {
    this.set("inline", value);
  }
  @Input() set kind(
    value: "success" | "info" | "info-square" | "warning" | "warning-alt" | "error",
  ) {
    this.set("kind", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set statusIconDescription(value: string) {
    this.set("statusIconDescription", value);
  }
  @Input() set subtitle(value: string) {
    this.set("subtitle", value);
  }
  @Input() set timeout(value: null | number) {
    this.set("timeout", value);
  }
}

@Directive({
  selector: "cds-actionable-notification-button",
})
export class CdsActionableNotificationButton extends CarbonElement<CDSActionableNotificationButton> {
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

/** Slots: subtitle, title, action. Events: cds-notification-beingclosed, cds-notification-closed. */
@Directive({
  selector: "cds-callout-notification",
})
export class CdsCalloutNotification extends CarbonElement<CDSCalloutNotification> {
  @Input() set actionButtonLabel(value: string) {
    this.set("actionButtonLabel", value);
  }
  @Input() set caption(value: string) {
    this.set("caption", value);
  }
  @Input({ transform: flag }) set closeOnEscape(value: boolean) {
    this.set("closeOnEscape", value);
  }
  @Input({ transform: flag }) set hasFocus(value: boolean) {
    this.set("hasFocus", value);
  }
  @Input({ transform: flag }) set hideCloseButton(value: boolean) {
    this.set("hideCloseButton", value);
  }
  @Input({ transform: flag }) set inline(value: boolean) {
    this.set("inline", value);
  }
  @Input() set kind(
    value: "success" | "info" | "info-square" | "warning" | "warning-alt" | "error",
  ) {
    this.set("kind", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set statusIconDescription(value: string) {
    this.set("statusIconDescription", value);
  }
  @Input() set subtitle(value: string) {
    this.set("subtitle", value);
  }
  @Input() set timeout(value: null | number) {
    this.set("timeout", value);
  }
  @Input() set titleId(value: string) {
    this.set("titleId", value);
  }
}

/** Slots: subtitle, title. Events: cds-notification-beingclosed, cds-notification-closed. */
@Directive({
  selector: "cds-inline-notification",
  host: { "(cds-notification-closed)": "openChange.emit(element.open)" },
})
export class CdsInlineNotification extends CarbonElement<CDSInlineNotification> {
  readonly openChange = output<boolean>();
  @Input({ transform: flag }) set hideCloseButton(value: boolean) {
    this.set("hideCloseButton", value);
  }
  @Input() set kind(
    value: "success" | "info" | "info-square" | "warning" | "warning-alt" | "error",
  ) {
    this.set("kind", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set statusIconDescription(value: string) {
    this.set("statusIconDescription", value);
  }
  @Input() set subtitle(value: string) {
    this.set("subtitle", value);
  }
  @Input() set timeout(value: null | number) {
    this.set("timeout", value);
  }
}

/** Slots: subtitle, title. Events: cds-notification-beingclosed, cds-notification-closed. */
@Directive({
  selector: "cds-toast-notification",
  host: { "(cds-notification-closed)": "openChange.emit(element.open)" },
})
export class CdsToastNotification extends CarbonElement<CDSToastNotification> {
  readonly openChange = output<boolean>();
  @Input() set caption(value: string) {
    this.set("caption", value);
  }
  @Input({ transform: flag }) set hideCloseButton(value: boolean) {
    this.set("hideCloseButton", value);
  }
  @Input() set kind(
    value: "success" | "info" | "info-square" | "warning" | "warning-alt" | "error",
  ) {
    this.set("kind", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set statusIconDescription(value: string) {
    this.set("statusIconDescription", value);
  }
  @Input() set subtitle(value: string) {
    this.set("subtitle", value);
  }
  @Input() set timeout(value: null | number) {
    this.set("timeout", value);
  }
}

interface CdsActionableNotificationDom extends CDSActionableNotification {
  addEventListener: KnownEvents;
}
interface CdsActionableNotificationButtonDom extends CDSActionableNotificationButton {
  addEventListener: KnownEvents;
}
interface CdsCalloutNotificationDom extends CDSCalloutNotification {
  addEventListener: KnownEvents;
}
interface CdsInlineNotificationDom extends CDSInlineNotification {
  addEventListener: KnownEvents;
}
interface CdsToastNotificationDom extends CDSToastNotification {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-actionable-notification": CdsActionableNotificationDom;
    "cds-actionable-notification-button": CdsActionableNotificationButtonDom;
    "cds-callout-notification": CdsCalloutNotificationDom;
    "cds-inline-notification": CdsInlineNotificationDom;
    "cds-toast-notification": CdsToastNotificationDom;
  }
  interface HTMLElementEventMap {
    "cds-notification-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-notification-closed": CustomEvent<{ triggeredBy: EventTarget | null }>;
  }
}
