// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/tabs/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSTab from "@carbon/web-components/es/components/tabs/tab.js";
import type CDSTabSkeleton from "@carbon/web-components/es/components/tabs/tab-skeleton.js";
import type CDSTabs from "@carbon/web-components/es/components/tabs/tabs.js";
import type CDSTabsSkeleton from "@carbon/web-components/es/components/tabs/tabs-skeleton.js";
import type CDSTabsVertical from "@carbon/web-components/es/components/tabs/tabs-vertical.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-tab-beingclosed, cds-tab-closed. */
@Directive({
  selector: "cds-tab",
})
export class CdsTab extends CarbonElement<CDSTab> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set badgeIndicator(value: boolean) {
    this.set("badgeIndicator", value);
  }
  @Input({ transform: flag }) set closeOnActivation(value: boolean) {
    this.set("closeOnActivation", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set enterDelayMs(value: number) {
    this.set("enterDelayMs", value);
  }
  @Input({ transform: flag }) set icon(value: boolean) {
    this.set("icon", value);
  }
  @Input({ transform: flag }) set iconOnly(value: boolean) {
    this.set("iconOnly", value);
  }
  @Input() set iconSize(value: "default" | "lg") {
    this.set("iconSize", value);
  }
  @Input() set leaveDelayMs(value: number) {
    this.set("leaveDelayMs", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input() set secondaryLabel(value: string) {
    this.set("secondaryLabel", value);
  }
  @Input() set tabTitle(value: string) {
    this.set("tabTitle", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input({ transform: flag }) set truncated(value: boolean) {
    this.set("truncated", value);
  }
  @Input() set type(value: "" | "container" | "contained") {
    this.set("type", value);
  }
  @Input() set value(value: string) {
    this.element.setAttribute("value", value);
  }
  @Input({ transform: flag }) set vertical(value: boolean) {
    this.set("vertical", value);
  }
}

@Directive({
  selector: "cds-tab-skeleton",
})
export class CdsTabSkeleton extends CarbonElement<CDSTabSkeleton> {}

/** Events: cds-tabs-beingselected, cds-tabs-selected, cds-content-switcher-beingselected, cds-content-switcher-selected. */
@Directive({
  selector: "cds-tabs",
  host: { "(cds-tabs-selected)": "valueChange.emit(element.value)" },
})
export class CdsTabs extends CarbonList<CDSTabs> {
  readonly valueChange = output<string>();
  @Input({ transform: flag }) set dismissable(value: boolean) {
    this.set("dismissable", value);
  }
  @Input({ transform: flag }) set fullWidth(value: boolean) {
    this.set("fullWidth", value);
  }
  @Input({ transform: flag }) set iconOnly(value: boolean) {
    this.set("iconOnly", value);
  }
  @Input() set iconSize(value: "default" | "lg") {
    this.set("iconSize", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input() set selectedIndex(value: number) {
    this.set("selectedIndex", value);
  }
  @Input() set selectedItemAssistiveText(value: string) {
    this.set("selectedItemAssistiveText", value);
  }
  @Input() set selectingItemsAssistiveText(value: string) {
    this.set("selectingItemsAssistiveText", value);
  }
  @Input() set selectionMode(value: string) {
    this.set("selectionMode", value);
  }
  @Input() set size(value: "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
  @Input() set triggerContent(value: string) {
    this.set("triggerContent", value);
  }
  @Input() set type(value: "" | "container" | "contained") {
    this.set("type", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
  @Input({ transform: flag }) set vertical(value: boolean) {
    this.set("vertical", value);
  }
}

@Directive({
  selector: "cds-tabs-skeleton",
})
export class CdsTabsSkeleton extends CarbonElement<CDSTabsSkeleton> {
  @Input({ transform: flag }) set contained(value: boolean) {
    this.set("contained", value);
  }
}

/** Slots: tabs, panel. */
@Directive({
  selector: "cds-tabs-vertical",
})
export class CdsTabsVertical extends CarbonElement<CDSTabsVertical> {
  @Input() set customHeight(value: string) {
    this.set("customHeight", value);
  }
}

interface CdsTabDom extends CDSTab {
  addEventListener: KnownEvents;
}
interface CdsTabSkeletonDom extends CDSTabSkeleton {
  addEventListener: KnownEvents;
}
interface CdsTabsDom extends CDSTabs {
  addEventListener: KnownEvents;
}
interface CdsTabsSkeletonDom extends CDSTabsSkeleton {
  addEventListener: KnownEvents;
}
interface CdsTabsVerticalDom extends CDSTabsVertical {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-tab": CdsTabDom;
    "cds-tab-skeleton": CdsTabSkeletonDom;
    "cds-tabs": CdsTabsDom;
    "cds-tabs-skeleton": CdsTabsSkeletonDom;
    "cds-tabs-vertical": CdsTabsVerticalDom;
  }
  interface HTMLElementEventMap {
    "cds-content-switcher-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-content-switcher-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-tab-beingclosed": CustomEvent<unknown>;
    "cds-tab-closed": CustomEvent<unknown>;
    "cds-tabs-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-tabs-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
  }
}
