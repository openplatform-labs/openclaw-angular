// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/form/index.js";
import { Directive } from "@angular/core";
import type CDSForm from "@carbon/web-components/es/components/form/form.js";
import type CDSFormItem from "@carbon/web-components/es/components/form/form-item.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-form",
})
export class CdsForm extends CarbonElement<CDSForm> {}

@Directive({
  selector: "cds-form-item",
})
export class CdsFormItem extends CarbonElement<CDSFormItem> {}

interface CdsFormDom extends CDSForm {
  addEventListener: KnownEvents;
}
interface CdsFormItemDom extends CDSFormItem {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-form": CdsFormDom;
    "cds-form-item": CdsFormItemDom;
  }
}
