// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/tag/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSDismissibleTag from "@carbon/web-components/es/components/tag/dismissible-tag.js";
import type CDSOperationalTag from "@carbon/web-components/es/components/tag/operational-tag.js";
import type CDSSelectableTag from "@carbon/web-components/es/components/tag/selectable-tag.js";
import type CDSTag from "@carbon/web-components/es/components/tag/tag.js";
import type CDSTagSkeleton from "@carbon/web-components/es/components/tag/tag-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-dismissible-tag-beingclosed, cds-dismissible-tag-closed, cds-tag-beingclosed, cds-tag-closed. */
@Directive({
  selector: "cds-dismissible-tag",
})
export class CdsDismissibleTag extends CarbonElement<CDSDismissibleTag> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set dismissTooltipAlignment(value: string) {
    this.set("dismissTooltipAlignment", value);
  }
  @Input() set dismissTooltipLabel(value: string) {
    this.set("dismissTooltipLabel", value);
  }
  @Input({ transform: flag }) set hasCustomIcon(value: boolean) {
    this.set("hasCustomIcon", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set size(value: "lg" | "md" | "sm") {
    this.set("size", value);
  }
  @Input() set tagTitle(value: string) {
    this.set("tagTitle", value);
  }
  @Input() set text(value: string) {
    this.set("text", value);
  }
  @Input() set type(
    value:
      | "red"
      | "magenta"
      | "purple"
      | "blue"
      | "cyan"
      | "teal"
      | "green"
      | "gray"
      | "cool-gray"
      | "warm-gray",
  ) {
    this.set("type", value);
  }
}

/** Events: cds-operational-tag-selected, cds-operational-tag-beingselected. */
@Directive({
  selector: "cds-operational-tag",
})
export class CdsOperationalTag extends CarbonElement<CDSOperationalTag> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set size(value: "lg" | "md" | "sm") {
    this.set("size", value);
  }
  @Input() set text(value: string) {
    this.set("text", value);
  }
  @Input() set type(
    value:
      | "red"
      | "magenta"
      | "purple"
      | "blue"
      | "cyan"
      | "teal"
      | "green"
      | "gray"
      | "cool-gray"
      | "warm-gray",
  ) {
    this.set("type", value);
  }
}

/** Events: cds-selectable-tag-selected, cds-selectable-tag-beingselected. */
@Directive({
  selector: "cds-selectable-tag",
  host: { "(cds-selectable-tag-selected)": "selectedChange.emit(element.selected)" },
})
export class CdsSelectableTag extends CarbonElement<CDSSelectableTag> {
  readonly selectedChange = output<boolean>();
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set selected(value: boolean) {
    this.set("selected", value);
  }
  @Input() set size(value: "lg" | "md" | "sm") {
    this.set("size", value);
  }
  @Input() set text(value: string) {
    this.set("text", value);
  }
}

/** Events: cds-tag-beingclosed, cds-tag-closed. */
@Directive({
  selector: "cds-tag",
})
export class CdsTag extends CarbonElement<CDSTag> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set hasCustomIcon(value: boolean) {
    this.set("hasCustomIcon", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set size(value: "lg" | "md" | "sm") {
    this.set("size", value);
  }
  @Input() set type(
    value:
      | "red"
      | "magenta"
      | "purple"
      | "blue"
      | "cyan"
      | "teal"
      | "green"
      | "gray"
      | "cool-gray"
      | "warm-gray",
  ) {
    this.set("type", value);
  }
}

@Directive({
  selector: "cds-tag-skeleton",
})
export class CdsTagSkeleton extends CarbonElement<CDSTagSkeleton> {
  @Input() set size(value: "lg" | "md" | "sm") {
    this.set("size", value);
  }
}

interface CdsDismissibleTagDom extends CDSDismissibleTag {
  addEventListener: KnownEvents;
}
interface CdsOperationalTagDom extends CDSOperationalTag {
  addEventListener: KnownEvents;
}
interface CdsSelectableTagDom extends CDSSelectableTag {
  addEventListener: KnownEvents;
}
interface CdsTagDom extends CDSTag {
  addEventListener: KnownEvents;
}
interface CdsTagSkeletonDom extends CDSTagSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-dismissible-tag": CdsDismissibleTagDom;
    "cds-operational-tag": CdsOperationalTagDom;
    "cds-selectable-tag": CdsSelectableTagDom;
    "cds-tag": CdsTagDom;
    "cds-tag-skeleton": CdsTagSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-dismissible-tag-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-dismissible-tag-closed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-operational-tag-beingselected": CustomEvent<unknown>;
    "cds-operational-tag-selected": CustomEvent<unknown>;
    "cds-selectable-tag-beingselected": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-selectable-tag-selected": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-tag-beingclosed": CustomEvent<unknown>;
    "cds-tag-closed": CustomEvent<unknown>;
  }
}
