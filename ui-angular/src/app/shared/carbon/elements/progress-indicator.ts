// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/progress-indicator/index.js";
import { Directive, Input } from "@angular/core";
import type CDSProgressIndicator from "@carbon/web-components/es/components/progress-indicator/progress-indicator.js";
import type CDSProgressIndicatorSkeleton from "@carbon/web-components/es/components/progress-indicator/progress-indicator-skeleton.js";
import type CDSProgressStep from "@carbon/web-components/es/components/progress-indicator/progress-step.js";
import type CDSProgressStepSkeleton from "@carbon/web-components/es/components/progress-indicator/progress-step-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-progress-indicator",
})
export class CdsProgressIndicator extends CarbonElement<CDSProgressIndicator> {
  @Input() set currentIndex(value: number) {
    this.set("currentIndex", value);
  }
  @Input() set onChange(value: unknown) {
    this.set("onChange", value);
  }
  @Input({ transform: flag }) set spaceEqually(value: boolean) {
    this.set("spaceEqually", value);
  }
  @Input({ transform: flag }) set vertical(value: boolean) {
    this.set("vertical", value);
  }
}

@Directive({
  selector: "cds-progress-indicator-skeleton",
})
export class CdsProgressIndicatorSkeleton extends CarbonElement<CDSProgressIndicatorSkeleton> {
  @Input({ transform: flag }) set vertical(value: boolean) {
    this.set("vertical", value);
  }
}

/** Slots: secondary-label-text. Events: cds-progress-step-click. */
@Directive({
  selector: "cds-progress-step",
})
export class CdsProgressStep extends CarbonElement<CDSProgressStep> {
  @Input({ transform: flag }) set clickable(value: boolean) {
    this.set("clickable", value);
  }
  @Input({ transform: flag }) set complete(value: boolean) {
    this.set("complete", value);
  }
  @Input({ transform: flag }) set current(value: boolean) {
    this.set("current", value);
  }
  @Input() set description(value: string) {
    this.set("description", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set iconLabel(value: string) {
    this.set("iconLabel", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set label(value: string) {
    this.set("label", value);
  }
  @Input() set secondaryLabel(value: string) {
    this.set("secondaryLabel", value);
  }
}

@Directive({
  selector: "cds-progress-step-skeleton",
})
export class CdsProgressStepSkeleton extends CarbonElement<CDSProgressStepSkeleton> {
  @Input({ transform: flag }) set vertical(value: boolean) {
    this.set("vertical", value);
  }
}

interface CdsProgressIndicatorDom extends CDSProgressIndicator {
  addEventListener: KnownEvents;
}
interface CdsProgressIndicatorSkeletonDom extends CDSProgressIndicatorSkeleton {
  addEventListener: KnownEvents;
}
interface CdsProgressStepDom extends CDSProgressStep {
  addEventListener: KnownEvents;
}
interface CdsProgressStepSkeletonDom extends CDSProgressStepSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-progress-indicator": CdsProgressIndicatorDom;
    "cds-progress-indicator-skeleton": CdsProgressIndicatorSkeletonDom;
    "cds-progress-step": CdsProgressStepDom;
    "cds-progress-step-skeleton": CdsProgressStepSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-progress-step-click": CustomEvent<unknown>;
  }
}
