// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/content-switcher/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSContentSwitcher from "@carbon/web-components/es/components/content-switcher/content-switcher.js";
import type CDSContentSwitcherItem from "@carbon/web-components/es/components/content-switcher/content-switcher-item.js";
import { CarbonElement, CarbonList, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-content-switcher-beingselected, cds-content-switcher-selected. */
@Directive({
  selector: "cds-content-switcher",
  host: { "(cds-content-switcher-selected)": "valueChange.emit(element.value)" },
})
export class CdsContentSwitcher extends CarbonList<CDSContentSwitcher> {
  readonly valueChange = output<string>();
  @Input({ transform: flag }) set iconOnly(value: boolean) {
    this.set("iconOnly", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input() set selectedIndex(value: number) {
    this.set("selectedIndex", value);
  }
  @Input() set selectionMode(value: string) {
    this.set("selectionMode", value);
  }
  @Input() set size(value: "" | "sm" | "lg" | "xl") {
    this.set("size", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

@Directive({
  selector: "cds-content-switcher-item",
})
export class CdsContentSwitcherItem extends CarbonElement<CDSContentSwitcherItem> {
  @Input() set align(value: string) {
    this.set("align", value);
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
  @Input() set leaveDelayMs(value: number) {
    this.set("leaveDelayMs", value);
  }
  @Input({ transform: flag }) set lowContrast(value: boolean) {
    this.set("lowContrast", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input() set value(value: string) {
    this.element.setAttribute("value", value);
  }
}

interface CdsContentSwitcherDom extends CDSContentSwitcher {
  addEventListener: KnownEvents;
}
interface CdsContentSwitcherItemDom extends CDSContentSwitcherItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-content-switcher": CdsContentSwitcherDom;
    "cds-content-switcher-item": CdsContentSwitcherItemDom;
  }
  interface HTMLElementEventMap {
    "cds-content-switcher-beingselected": CustomEvent<{ item: HTMLElement & { value: string } }>;
    "cds-content-switcher-selected": CustomEvent<{ item: HTMLElement & { value: string } }>;
  }
}
