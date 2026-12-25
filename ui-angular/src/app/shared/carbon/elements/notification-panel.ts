// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/notification-panel/index.js";
import { Directive, Input } from "@angular/core";
import type CDSNotification from "@carbon/web-components/es/components/notification-panel/notification.js";
import type CDSNotificationFooter from "@carbon/web-components/es/components/notification-panel/notification-footer.js";
import type CDSNotificationPanel from "@carbon/web-components/es/components/notification-panel/notification-panel.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: title, description. Events: cds-notification-dismiss. */
@Directive({
  selector: "cds-notification",
})
export class CdsNotification extends CarbonElement<CDSNotification> {
  @Input() set dateTimeLocale(value: string) {
    this.set("dateTimeLocale", value);
  }
  @Input() set timestamp(value: Date) {
    this.set("timestamp", value);
  }
  @Input() set type(value: "error" | "warning" | "success" | "informational") {
    this.set("type", value);
  }
}

/** Events: cds-notification-view-all, cds-notification-settings. */
@Directive({
  selector: "cds-notification-footer",
})
export class CdsNotificationFooter extends CarbonElement<CDSNotificationFooter> {
  @Input() set viewAllLabel(value: string) {
    this.set("viewAllLabel", value);
  }
}

/** Slots: today, previous, footer. Events: cds-notification-panel-beingclosed, cds-notification-dismiss-all, cds-notification-donot-disturb-change, cds-notification-click-outside. */
@Directive({
  selector: "cds-notification-panel",
})
export class CdsNotificationPanel extends CarbonElement<CDSNotificationPanel> {
  @Input() set dateTimeLocale(value: string) {
    this.set("dateTimeLocale", value);
  }
  @Input() set dismissAllLabel(value: string) {
    this.set("dismissAllLabel", value);
  }
  @Input() set doNotDisturbLabel(value: string) {
    this.set("doNotDisturbLabel", value);
  }
  @Input() set emptyStateLabel(value: string) {
    this.set("emptyStateLabel", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set previousText(value: string) {
    this.set("previousText", value);
  }
  @Input() set titleText(value: string) {
    this.set("titleText", value);
  }
  @Input() set todayText(value: string) {
    this.set("todayText", value);
  }
  @Input() set triggerButtonRef(value: HTMLElement) {
    this.set("triggerButtonRef", value);
  }
}

interface CdsNotificationDom extends CDSNotification {
  addEventListener: KnownEvents;
}
interface CdsNotificationFooterDom extends CDSNotificationFooter {
  addEventListener: KnownEvents;
}
interface CdsNotificationPanelDom extends CDSNotificationPanel {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-notification": CdsNotificationDom;
    "cds-notification-footer": CdsNotificationFooterDom;
    "cds-notification-panel": CdsNotificationPanelDom;
  }
  interface HTMLElementEventMap {
    "cds-notification-click-outside": CustomEvent<unknown>;
    "cds-notification-dismiss": CustomEvent<unknown>;
    "cds-notification-dismiss-all": CustomEvent<unknown>;
    "cds-notification-donot-disturb-change": CustomEvent<unknown>;
    "cds-notification-panel-beingclosed": CustomEvent<unknown>;
    "cds-notification-settings": CustomEvent<unknown>;
    "cds-notification-view-all": CustomEvent<unknown>;
  }
}
