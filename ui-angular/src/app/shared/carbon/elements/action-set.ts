// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/action-set/index.js";
import { Directive, Input } from "@angular/core";
import type CDSActionSet from "@carbon/web-components/es/components/action-set/action-set.js";
import { CarbonElement, flag } from "../carbon-element";

@Directive({
  selector: "cds-action-set",
})
export class CdsActionSet extends CarbonElement<CDSActionSet> {
  @Input() set actions(value: unknown) {
    this.set("actions", value);
  }
  @Input() set buttonSize(value: "sm" | "md" | "lg" | "xl" | "2xl") {
    this.set("buttonSize", value);
  }
  @Input({ transform: flag }) set disableStacking(value: boolean) {
    this.set("disableStacking", value);
  }
  @Input() set size(value: "sm" | "md" | "lg" | "xl" | "2xl") {
    this.set("size", value);
  }
}
