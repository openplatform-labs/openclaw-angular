// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/search/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSSearch from "@carbon/web-components/es/components/search/search.js";
import type CDSSearchSkeleton from "@carbon/web-components/es/components/search/search-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-search-input. */
@Directive({
  selector: "cds-search",
  host: { "(cds-search-input)": "valueChange.emit($event.detail.value)" },
})
export class CdsSearch extends CarbonElement<CDSSearch> {
  readonly valueChange = output<string>();
  @Input() set autoComplete(value: string) {
    this.set("autoComplete", value);
  }
  @Input() set closeButtonLabelText(value: string) {
    this.set("closeButtonLabelText", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set expandable(value: boolean) {
    this.set("expandable", value);
  }
  @Input({ transform: flag }) set expanded(value: boolean) {
    this.set("expanded", value);
  }
  @Input({ transform: flag }) set hasCustomIcon(value: boolean) {
    this.set("hasCustomIcon", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set placeholder(value: string) {
    this.set("placeholder", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

@Directive({
  selector: "cds-search-skeleton",
})
export class CdsSearchSkeleton extends CarbonElement<CDSSearchSkeleton> {
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

interface CdsSearchDom extends CDSSearch {
  addEventListener: KnownEvents;
}
interface CdsSearchSkeletonDom extends CDSSearchSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-search": CdsSearchDom;
    "cds-search-skeleton": CdsSearchSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-search-input": CustomEvent<{ value: string }>;
  }
}
