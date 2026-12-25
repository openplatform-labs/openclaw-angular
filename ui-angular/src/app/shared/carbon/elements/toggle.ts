// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/toggle/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSToggle from "@carbon/web-components/es/components/toggle/toggle.js";
import type CDSToggleSkeleton from "@carbon/web-components/es/components/toggle/toggle-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: label-text, checked-text, unchecked-text. Events: cds-toggle-changed, cds-checkbox-changed. */
@Directive({
  selector: "cds-toggle",
  host: { "(cds-toggle-changed)": "toggledChange.emit(element.toggled)" },
})
export class CdsToggle extends CarbonElement<CDSToggle> {
  readonly toggledChange = output<boolean>();
  @Input() set ariaLabelledby(value: string) {
    this.set("ariaLabelledby", value);
  }
  @Input({ transform: flag }) set dataTable(value: boolean) {
    this.set("dataTable", value);
  }
  @Input({ transform: flag }) set defaultChecked(value: boolean) {
    this.set("defaultChecked", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set hideCheckbox(value: boolean) {
    this.set("hideCheckbox", value);
  }
  @Input({ transform: flag }) set hideLabel(value: boolean) {
    this.set("hideLabel", value);
  }
  @Input({ transform: flag }) set indeterminate(value: boolean) {
    this.set("indeterminate", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set invalidText(value: string) {
    this.set("invalidText", value);
  }
  @Input() set labelA(value: string) {
    this.set("labelA", value);
  }
  @Input() set labelB(value: string) {
    this.set("labelB", value);
  }
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
  }
  @Input({ transform: flag }) set readOnly(value: boolean) {
    this.set("readOnly", value);
  }
  @Input() set size(value: "" | "sm") {
    this.set("size", value);
  }
  @Input({ transform: flag }) set toggled(value: boolean) {
    this.set("toggled", value);
  }
  @Input() set value(value: string) {
    this.set("value", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
  @Input() set warnText(value: string) {
    this.set("warnText", value);
  }
}

@Directive({
  selector: "cds-toggle-skeleton",
})
export class CdsToggleSkeleton extends CarbonElement<CDSToggleSkeleton> {}

interface CdsToggleDom extends CDSToggle {
  addEventListener: KnownEvents;
}
interface CdsToggleSkeletonDom extends CDSToggleSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-toggle": CdsToggleDom;
    "cds-toggle-skeleton": CdsToggleSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-checkbox-changed": CustomEvent<{ checked: boolean }>;
    "cds-toggle-changed": CustomEvent<{ checked: boolean; toggled: boolean }>;
  }
}
