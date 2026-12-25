// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/contained-list/index.js";
import { Directive, Input } from "@angular/core";
import type CDSContainedList from "@carbon/web-components/es/components/contained-list/contained-list.js";
import type CDSContainedListDescription from "@carbon/web-components/es/components/contained-list/contained-list-description.js";
import type CDSContainedListItem from "@carbon/web-components/es/components/contained-list/contained-list-item.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: action, label. */
@Directive({
  selector: "cds-contained-list",
})
export class CdsContainedList extends CarbonElement<CDSContainedList> {
  @Input({ transform: flag }) set isInset(value: boolean) {
    this.set("isInset", value);
  }
  @Input() set kind(value: "on-page" | "disclosed") {
    this.set("kind", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set size(value: "sm" | "md" | "lg" | "xl") {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-contained-list-description",
})
export class CdsContainedListDescription extends CarbonElement<CDSContainedListDescription> {}

/** Slots: icon, action. Events: cds-contained-list-item-click. */
@Directive({
  selector: "cds-contained-list-item",
})
export class CdsContainedListItem extends CarbonElement<CDSContainedListItem> {
  @Input({ transform: flag }) set clickable(value: boolean) {
    this.set("clickable", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
}

interface CdsContainedListDom extends CDSContainedList {
  addEventListener: KnownEvents;
}
interface CdsContainedListDescriptionDom extends CDSContainedListDescription {
  addEventListener: KnownEvents;
}
interface CdsContainedListItemDom extends CDSContainedListItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-contained-list": CdsContainedListDom;
    "cds-contained-list-description": CdsContainedListDescriptionDom;
    "cds-contained-list-item": CdsContainedListItemDom;
  }
  interface HTMLElementEventMap {
    "cds-contained-list-item-click": CustomEvent<{ item: HTMLElement }>;
  }
}
