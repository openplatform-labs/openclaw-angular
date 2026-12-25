// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/checkbox/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSCheckbox from "@carbon/web-components/es/components/checkbox/checkbox.js";
import type CDSCheckboxGroup from "@carbon/web-components/es/components/checkbox/checkbox-group.js";
import type CDSCheckboxSkeleton from "@carbon/web-components/es/components/checkbox/checkbox-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-checkbox-changed. */
@Directive({
  selector: "cds-checkbox",
  host: { "(cds-checkbox-changed)": "checkedChange.emit(element.checked)" },
})
export class CdsCheckbox extends CarbonElement<CDSCheckbox> {
  readonly checkedChange = output<boolean>();
  @Input({ transform: flag }) set checked(value: boolean) {
    this.set("checked", value);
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
  @Input() set labelText(value: string) {
    this.set("labelText", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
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
  selector: "cds-checkbox-group",
})
export class CdsCheckboxGroup extends CarbonElement<CDSCheckboxGroup> {
  @Input() set ariaLabelledBy(value: string) {
    this.set("ariaLabelledBy", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set helperText(value: string) {
    this.set("helperText", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set invalidText(value: string) {
    this.set("invalidText", value);
  }
  @Input() set legendId(value: string) {
    this.set("legendId", value);
  }
  @Input() set legendText(value: string) {
    this.set("legendText", value);
  }
  @Input() set orientation(value: "horizontal" | "vertical") {
    this.set("orientation", value);
  }
  @Input({ transform: flag }) set readonly(value: boolean) {
    this.set("readonly", value);
  }
  @Input({ transform: flag }) set warn(value: boolean) {
    this.set("warn", value);
  }
  @Input() set warnText(value: string) {
    this.set("warnText", value);
  }
}

@Directive({
  selector: "cds-checkbox-skeleton",
})
export class CdsCheckboxSkeleton extends CarbonElement<CDSCheckboxSkeleton> {}

interface CdsCheckboxDom extends CDSCheckbox {
  addEventListener: KnownEvents;
}
interface CdsCheckboxGroupDom extends CDSCheckboxGroup {
  addEventListener: KnownEvents;
}
interface CdsCheckboxSkeletonDom extends CDSCheckboxSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-checkbox": CdsCheckboxDom;
    "cds-checkbox-group": CdsCheckboxGroupDom;
    "cds-checkbox-skeleton": CdsCheckboxSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-checkbox-changed": CustomEvent<{ checked: boolean }>;
  }
}
