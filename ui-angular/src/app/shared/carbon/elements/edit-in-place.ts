// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/edit-in-place/index.js";
import { Directive, Input } from "@angular/core";
import type CDSEditInPlace from "@carbon/web-components/es/components/edit-in-place/edit-in-place.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-edit-in-place-change, cds-edit-in-place-save, cds-edit-in-place-cancel, cds-edit-in-place-blur. */
@Directive({
  selector: "cds-edit-in-place",
})
export class CdsEditInPlace extends CarbonElement<CDSEditInPlace> {
  @Input() set cancelLabel(value: string) {
    this.set("cancelLabel", value);
  }
  @Input() set defaultValue(value: string) {
    this.set("defaultValue", value);
  }
  @Input({ transform: flag }) set editAlwaysVisible(value: boolean) {
    this.set("editAlwaysVisible", value);
  }
  @Input() set editLabel(value: string) {
    this.set("editLabel", value);
  }
  @Input({ transform: flag }) set inheritTypography(value: boolean) {
    this.set("inheritTypography", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set invalidText(value: string) {
    this.set("invalidText", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set placeholder(value: string) {
    this.set("placeholder", value);
  }
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input() set readOnlyLabel(value: string) {
    this.set("readOnlyLabel", value);
  }
  @Input() set readOnlyToggleTipText(value: string) {
    this.set("readOnlyToggleTipText", value);
  }
  @Input() set saveLabel(value: string) {
    this.set("saveLabel", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set toggleTipAlignment(
    value:
      | "top"
      | "top-left"
      | "top-right"
      | "bottom"
      | "bottom-left"
      | "bottom-right"
      | "left"
      | "right",
  ) {
    this.set("toggleTipAlignment", value);
  }
  @Input() set tooltipAlignment(
    value:
      | "top"
      | "top-left"
      | "top-right"
      | "bottom"
      | "bottom-left"
      | "bottom-right"
      | "left"
      | "right",
  ) {
    this.set("tooltipAlignment", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
}

interface CdsEditInPlaceDom extends CDSEditInPlace {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-edit-in-place": CdsEditInPlaceDom;
  }
  interface HTMLElementEventMap {
    "cds-edit-in-place-blur": CustomEvent<unknown>;
    "cds-edit-in-place-cancel": CustomEvent<unknown>;
    "cds-edit-in-place-change": CustomEvent<unknown>;
    "cds-edit-in-place-save": CustomEvent<unknown>;
  }
}
