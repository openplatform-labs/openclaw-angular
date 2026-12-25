// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/code-snippet/index.js";
import { Directive, Input } from "@angular/core";
import type CDSCodeSnippet from "@carbon/web-components/es/components/code-snippet/code-snippet.js";
import type CDSCodeSnippetSkeleton from "@carbon/web-components/es/components/code-snippet/code-snippet-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-code-snippet",
})
export class CdsCodeSnippet extends CarbonElement<CDSCodeSnippet> {
  @Input() set copyText(value: string) {
    this.set("copyText", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set feedback(value: string) {
    this.set("feedback", value);
  }
  @Input() set feedbackTimeout(value: number) {
    this.set("feedbackTimeout", value);
  }
  @Input({ transform: flag }) set hideCopyButton(value: boolean) {
    this.set("hideCopyButton", value);
  }
  @Input() set maxCollapsedNumberOfRows(value: number) {
    this.set("maxCollapsedNumberOfRows", value);
  }
  @Input() set maxExpandedNumberOfRows(value: number) {
    this.set("maxExpandedNumberOfRows", value);
  }
  @Input() set minCollapsedNumberOfRows(value: number) {
    this.set("minCollapsedNumberOfRows", value);
  }
  @Input() set minExpandedNumberOfRows(value: number) {
    this.set("minExpandedNumberOfRows", value);
  }
  @Input() set showLessText(value: string) {
    this.set("showLessText", value);
  }
  @Input() set showMoreText(value: string) {
    this.set("showMoreText", value);
  }
  @Input() set tooltipContent(value: string) {
    this.set("tooltipContent", value);
  }
  @Input() set type(value: "single" | "inline" | "multi") {
    this.set("type", value);
  }
  @Input({ transform: flag }) set wrapText(value: boolean) {
    this.set("wrapText", value);
  }
}

@Directive({
  selector: "cds-code-snippet-skeleton",
})
export class CdsCodeSnippetSkeleton extends CarbonElement<CDSCodeSnippetSkeleton> {
  @Input() set type(value: "single" | "inline" | "multi") {
    this.set("type", value);
  }
}

interface CdsCodeSnippetDom extends CDSCodeSnippet {
  addEventListener: KnownEvents;
}
interface CdsCodeSnippetSkeletonDom extends CDSCodeSnippetSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-code-snippet": CdsCodeSnippetDom;
    "cds-code-snippet-skeleton": CdsCodeSnippetSkeletonDom;
  }
}
