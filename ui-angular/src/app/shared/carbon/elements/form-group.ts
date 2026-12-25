// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/form-group/index.js";
import { Directive, Input } from "@angular/core";
import type CDSFormGroup from "@carbon/web-components/es/components/form-group/form-group.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-form-group",
})
export class CdsFormGroup extends CarbonElement<CDSFormGroup> {
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set legendId(value: unknown) {
    this.set("legendId", value);
  }
  @Input() set legendText(value: string) {
    this.set("legendText", value);
  }
  @Input({ transform: flag }) set message(value: boolean) {
    this.set("message", value);
  }
  @Input() set messageText(value: string) {
    this.set("messageText", value);
  }
}

interface CdsFormGroupDom extends CDSFormGroup {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-form-group": CdsFormGroupDom;
  }
}
