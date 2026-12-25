// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/page-header/index.js";
import { Directive, Input } from "@angular/core";
import type CDSPageHeader from "@carbon/web-components/es/components/page-header/page-header.js";
import type CDSPageHeaderActionsSet from "@carbon/web-components/es/components/page-header/page-header-actions-set/page-header-actions-set.js";
import type CDSPageHeaderBreadcrumb from "@carbon/web-components/es/components/page-header/page-header-breadcrumb.js";
import type CDSPageHeaderBreadcrumbsSet from "@carbon/web-components/es/components/page-header/page-header-breadcrumbs-set/page-header-breadcrumbs-set.js";
import type CDSPageHeaderContent from "@carbon/web-components/es/components/page-header/page-header-content.js";
import type CDSPageHeaderContentText from "@carbon/web-components/es/components/page-header/page-header-content-text.js";
import type CDSPageHeaderHeroImage from "@carbon/web-components/es/components/page-header/page-header-hero-image.js";
import type CDSPageHeaderTabs from "@carbon/web-components/es/components/page-header/page-header-tabs.js";
import type CDSPageHeaderTagsSet from "@carbon/web-components/es/components/page-header/page-header-tags-set/page-header-tags-set.js";
import type CDSPageHeaderTitleBreadcrumb from "@carbon/web-components/es/components/page-header/page-header-title-breadcrumb.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-page-header-fully-collapsed, cds-page-header-title-clipped, cds-page-header-content-actions-clipped. */
@Directive({
  selector: "cds-page-header",
})
export class CdsPageHeader extends CarbonElement<CDSPageHeader> {
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input({ transform: flag }) set fullWidthGrid(value: boolean) {
    this.set("fullWidthGrid", value);
  }
  @Input({ transform: flag }) set narrowGrid(value: boolean) {
    this.set("narrowGrid", value);
  }
}

@Directive({
  selector: "cds-page-header-actions-set",
})
export class CdsPageHeaderActionsSet extends CarbonElement<CDSPageHeaderActionsSet> {
  @Input() set actionsData(value: unknown) {
    this.set("actionsData", value);
  }
  @Input() set hiddenItems(value: unknown) {
    this.set("hiddenItems", value);
  }
  @Input() set overflowAriaLabel(value: string) {
    this.set("overflowAriaLabel", value);
  }
  @Input() set toolbarAriaLabel(value: string) {
    this.set("toolbarAriaLabel", value);
  }
}

@Directive({
  selector: "cds-page-header-breadcrumb",
})
export class CdsPageHeaderBreadcrumb extends CarbonElement<CDSPageHeaderBreadcrumb> {
  @Input() set actionsAriaLabel(value: string) {
    this.set("actionsAriaLabel", value);
  }
  @Input({ transform: flag }) set border(value: boolean) {
    this.set("border", value);
  }
  @Input({ transform: flag }) set contentActionsFlush(value: boolean) {
    this.set("contentActionsFlush", value);
  }
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input({ transform: flag }) set pageActionsFlush(value: boolean) {
    this.set("pageActionsFlush", value);
  }
  @Input({ transform: flag }) set withinGrid(value: boolean) {
    this.set("withinGrid", value);
  }
}

@Directive({
  selector: "cds-page-header-breadcrumbs-set",
})
export class CdsPageHeaderBreadcrumbsSet extends CarbonElement<CDSPageHeaderBreadcrumbsSet> {
  @Input() set breadcrumbAriaLabel(value: string) {
    this.set("breadcrumbAriaLabel", value);
  }
  @Input() set breadcrumbsData(value: unknown) {
    this.set("breadcrumbsData", value);
  }
  @Input() set overflowAriaLabel(value: string) {
    this.set("overflowAriaLabel", value);
  }
}

/** Events: cds-page-header-content-actions-registered. */
@Directive({
  selector: "cds-page-header-content",
})
export class CdsPageHeaderContent extends CarbonElement<CDSPageHeaderContent> {
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input() set titleLevel(value: "h1" | "h2" | "h3" | "h4" | "h5" | "h6") {
    this.set("titleLevel", value);
  }
  @Input({ transform: flag }) set withinGrid(value: boolean) {
    this.set("withinGrid", value);
  }
}

@Directive({
  selector: "cds-page-header-content-text",
})
export class CdsPageHeaderContentText extends CarbonElement<CDSPageHeaderContentText> {
  @Input() set subtitle(value: string) {
    this.set("subtitle", value);
  }
  @Input() set subtitleLevel(value: "h2" | "h3" | "h4" | "h5" | "h6") {
    this.set("subtitleLevel", value);
  }
}

@Directive({
  selector: "cds-page-header-hero-image",
})
export class CdsPageHeaderHeroImage extends CarbonElement<CDSPageHeaderHeroImage> {
  @Input() set objectFit(value: "cover" | "contain" | "fill" | "none") {
    this.set("objectFit", value);
  }
}

@Directive({
  selector: "cds-page-header-tabs",
})
export class CdsPageHeaderTabs extends CarbonElement<CDSPageHeaderTabs> {
  @Input() set context(value: unknown) {
    this.set("context", value);
  }
  @Input({ transform: flag }) set disableStickyTabBar(value: boolean) {
    this.set("disableStickyTabBar", value);
  }
}

@Directive({
  selector: "cds-page-header-tags-set",
})
export class CdsPageHeaderTagsSet extends CarbonElement<CDSPageHeaderTagsSet> {
  @Input() set hiddenTags(value: unknown) {
    this.set("hiddenTags", value);
  }
  @Input() set tagsData(value: unknown) {
    this.set("tagsData", value);
  }
}

@Directive({
  selector: "cds-page-header-title-breadcrumb",
})
export class CdsPageHeaderTitleBreadcrumb extends CarbonElement<CDSPageHeaderTitleBreadcrumb> {}

interface CdsPageHeaderDom extends CDSPageHeader {
  addEventListener: KnownEvents;
}
interface CdsPageHeaderBreadcrumbDom extends CDSPageHeaderBreadcrumb {
  addEventListener: KnownEvents;
}
interface CdsPageHeaderContentDom extends CDSPageHeaderContent {
  addEventListener: KnownEvents;
}
interface CdsPageHeaderContentTextDom extends CDSPageHeaderContentText {
  addEventListener: KnownEvents;
}
interface CdsPageHeaderHeroImageDom extends CDSPageHeaderHeroImage {
  addEventListener: KnownEvents;
}
interface CdsPageHeaderTabsDom extends CDSPageHeaderTabs {
  addEventListener: KnownEvents;
}
interface CdsPageHeaderTitleBreadcrumbDom extends CDSPageHeaderTitleBreadcrumb {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-page-header": CdsPageHeaderDom;
    "cds-page-header-breadcrumb": CdsPageHeaderBreadcrumbDom;
    "cds-page-header-content": CdsPageHeaderContentDom;
    "cds-page-header-content-text": CdsPageHeaderContentTextDom;
    "cds-page-header-hero-image": CdsPageHeaderHeroImageDom;
    "cds-page-header-tabs": CdsPageHeaderTabsDom;
    "cds-page-header-title-breadcrumb": CdsPageHeaderTitleBreadcrumbDom;
  }
  interface HTMLElementEventMap {
    "cds-page-header-content-actions-clipped": CustomEvent<unknown>;
    "cds-page-header-content-actions-registered": CustomEvent<unknown>;
    "cds-page-header-fully-collapsed": CustomEvent<unknown>;
    "cds-page-header-title-clipped": CustomEvent<unknown>;
  }
}
