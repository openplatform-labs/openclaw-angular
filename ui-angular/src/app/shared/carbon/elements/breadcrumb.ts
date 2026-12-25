// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/breadcrumb/index.js";
import { Directive, Input } from "@angular/core";
import type CDSBreadcrumb from "@carbon/web-components/es/components/breadcrumb/breadcrumb.js";
import type CDSBreadcrumbItem from "@carbon/web-components/es/components/breadcrumb/breadcrumb-item.js";
import type CDSBreadcrumbLink from "@carbon/web-components/es/components/breadcrumb/breadcrumb-link.js";
import type CDSBreadcrumbSkeleton from "@carbon/web-components/es/components/breadcrumb/breadcrumb-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-breadcrumb",
})
export class CdsBreadcrumb extends CarbonElement<CDSBreadcrumb> {
  @Input({ transform: flag }) set noTrailingSlash(value: boolean) {
    this.set("noTrailingSlash", value);
  }
  @Input() set size(value: "sm" | "md") {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-breadcrumb-item",
})
export class CdsBreadcrumbItem extends CarbonElement<CDSBreadcrumbItem> {}

@Directive({
  selector: "cds-breadcrumb-link",
})
export class CdsBreadcrumbLink extends CarbonElement<CDSBreadcrumbLink> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set hreflang(value: string) {
    this.set("hreflang", value);
  }
  @Input({ transform: flag }) set inline(value: boolean) {
    this.set("inline", value);
  }
  @Input({ transform: flag }) set isCurrentPage(value: boolean) {
    this.set("isCurrentPage", value);
  }
  @Input() set linkRole(value: string) {
    this.set("linkRole", value);
  }
  @Input() set ping(value: string) {
    this.set("ping", value);
  }
  @Input() set rel(value: string) {
    this.set("rel", value);
  }
  @Input() set size(value: string) {
    this.set("size", value);
  }
  @Input() set target(value: string) {
    this.set("target", value);
  }
  @Input() set type(value: string) {
    this.set("type", value);
  }
  @Input({ transform: flag }) set visited(value: boolean) {
    this.set("visited", value);
  }
}

@Directive({
  selector: "cds-breadcrumb-skeleton",
})
export class CdsBreadcrumbSkeleton extends CarbonElement<CDSBreadcrumbSkeleton> {
  @Input() set items(value: number) {
    this.set("items", value);
  }
  @Input({ transform: flag }) set noTrailingSlash(value: boolean) {
    this.set("noTrailingSlash", value);
  }
  @Input() set size(value: "sm" | "md") {
    this.set("size", value);
  }
}

interface CdsBreadcrumbDom extends CDSBreadcrumb {
  addEventListener: KnownEvents;
}
interface CdsBreadcrumbItemDom extends CDSBreadcrumbItem {
  addEventListener: KnownEvents;
}
interface CdsBreadcrumbLinkDom extends CDSBreadcrumbLink {
  addEventListener: KnownEvents;
}
interface CdsBreadcrumbSkeletonDom extends CDSBreadcrumbSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-breadcrumb": CdsBreadcrumbDom;
    "cds-breadcrumb-item": CdsBreadcrumbItemDom;
    "cds-breadcrumb-link": CdsBreadcrumbLinkDom;
    "cds-breadcrumb-skeleton": CdsBreadcrumbSkeletonDom;
  }
}
