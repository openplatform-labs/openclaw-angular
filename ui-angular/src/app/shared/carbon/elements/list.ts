// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/list/index.js";
import { Directive, Input } from "@angular/core";
import type CDSListItem from "@carbon/web-components/es/components/list/list-item.js";
import type CDSOrderedList from "@carbon/web-components/es/components/list/ordered-list.js";
import type CDSUnorderedList from "@carbon/web-components/es/components/list/unordered-list.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: nested. */
@Directive({
  selector: "cds-list-item",
})
export class CdsListItem extends CarbonElement<CDSListItem> {
  @Input({ transform: flag }) set nested(value: boolean) {
    this.set("nested", value);
  }
}

@Directive({
  selector: "cds-ordered-list",
})
export class CdsOrderedList extends CarbonElement<CDSOrderedList> {
  @Input({ transform: flag }) set isExpressive(value: boolean) {
    this.set("isExpressive", value);
  }
  @Input({ transform: flag }) set native(value: boolean) {
    this.set("native", value);
  }
  @Input({ transform: flag }) set nested(value: boolean) {
    this.set("nested", value);
  }
}

@Directive({
  selector: "cds-unordered-list",
})
export class CdsUnorderedList extends CarbonElement<CDSUnorderedList> {
  @Input({ transform: flag }) set isExpressive(value: boolean) {
    this.set("isExpressive", value);
  }
  @Input({ transform: flag }) set nested(value: boolean) {
    this.set("nested", value);
  }
}

interface CdsListItemDom extends CDSListItem {
  addEventListener: KnownEvents;
}
interface CdsOrderedListDom extends CDSOrderedList {
  addEventListener: KnownEvents;
}
interface CdsUnorderedListDom extends CDSUnorderedList {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-list-item": CdsListItemDom;
    "cds-ordered-list": CdsOrderedListDom;
    "cds-unordered-list": CdsUnorderedListDom;
  }
}
