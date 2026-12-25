// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/tearsheet/index.js";
import { Directive, Input } from "@angular/core";
import type CDSTearsheet from "@carbon/web-components/es/components/tearsheet/tearsheet.js";
import type CDSTearsheetBody from "@carbon/web-components/es/components/tearsheet/tearsheet-body.js";
import type CDSTearsheetFooter from "@carbon/web-components/es/components/tearsheet/tearsheet-footer.js";
import type CDSTearsheetHeader from "@carbon/web-components/es/components/tearsheet/tearsheet-header.js";
import type CDSTearsheetHeaderContent from "@carbon/web-components/es/components/tearsheet/tearsheet-header-content.js";
import type CDSTearsheetInfluencer from "@carbon/web-components/es/components/tearsheet/tearsheet-influencer.js";
import type CDSTearsheetNavigationBar from "@carbon/web-components/es/components/tearsheet/tearsheet-navigation-bar.js";
import type CDSTearsheetScroller from "@carbon/web-components/es/components/tearsheet/tearsheet-scroller.js";
import type CDSTearsheetStack from "@carbon/web-components/es/components/tearsheet/tearsheet-stack.js";
import type CDSTearsheetSummaryContent from "@carbon/web-components/es/components/tearsheet/tearsheet-summary-content.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Slots: header, influencer, body, footer. Events: cds-tearsheet-beingclosed, cds-tearsheet-closed, cds-tearsheet-collapse-change, cds-tearsheet-opened. */
@Directive({
  selector: "cds-tearsheet",
})
export class CdsTearsheet extends CarbonElement<CDSTearsheet> {
  @Input() set containerClassName(value: string) {
    this.set("containerClassName", value);
  }
  @Input() set influencerWidth(value: string) {
    this.set("influencerWidth", value);
  }
  @Input() set launcherButtonRef(value: HTMLElement) {
    this.set("launcherButtonRef", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set preventCloseOnClickOutside(value: boolean) {
    this.set("preventCloseOnClickOutside", value);
  }
  @Input() set selectorPrimaryFocus(value: string) {
    this.set("selectorPrimaryFocus", value);
  }
  @Input() set selectorsFloatingMenus(value: string) {
    this.set("selectorsFloatingMenus", value);
  }
  @Input() set summaryContentWidth(value: string) {
    this.set("summaryContentWidth", value);
  }
  @Input() set variant(value: "wide" | "narrow") {
    this.set("variant", value);
  }
  @Input() set verticalGap(value: string) {
    this.set("verticalGap", value);
  }
}

/** Slots: influencer, main-content, summary-content. */
@Directive({
  selector: "cds-tearsheet-body",
})
export class CdsTearsheetBody extends CarbonElement<CDSTearsheetBody> {
  @Input({ transform: flag }) set isFlush(value: boolean) {
    this.set("isFlush", value);
  }
}

@Directive({
  selector: "cds-tearsheet-footer",
})
export class CdsTearsheetFooter extends CarbonElement<CDSTearsheetFooter> {
  @Input() set actions(value: unknown) {
    this.set("actions", value);
  }
  @Input() set buttonSize(value: "sm" | "md" | "lg" | "xl" | "2xl") {
    this.set("buttonSize", value);
  }
}

/** Slots: header-content, navigation-bar. Events: cds-tearsheet-header-collapse-change. */
@Directive({
  selector: "cds-tearsheet-header",
})
export class CdsTearsheetHeader extends CarbonElement<CDSTearsheetHeader> {
  @Input() set closeIconDescription(value: string) {
    this.set("closeIconDescription", value);
  }
  @Input({ transform: flag }) set disableHeaderCollapse(value: boolean) {
    this.set("disableHeaderCollapse", value);
  }
  @Input({ transform: flag }) set hideCloseButton(value: boolean) {
    this.set("hideCloseButton", value);
  }
}

/** Slots: label, title-start, title-end, description, decorator. Events: cds-tearsheet-header-close-button-clicked. */
@Directive({
  selector: "cds-tearsheet-header-content",
})
export class CdsTearsheetHeaderContent extends CarbonElement<CDSTearsheetHeaderContent> {}

/** Events: cds-tearsheet-influencer-closed. */
@Directive({
  selector: "cds-tearsheet-influencer",
})
export class CdsTearsheetInfluencer extends CarbonElement<CDSTearsheetInfluencer> {
  @Input() set influencerPanelAriaLabel(value: string) {
    this.set("influencerPanelAriaLabel", value);
  }
  @Input({ transform: flag }) set influencerPanelOpen(value: boolean) {
    this.set("influencerPanelOpen", value);
  }
  @Input({ transform: flag }) set isFlush(value: boolean) {
    this.set("isFlush", value);
  }
}

@Directive({
  selector: "cds-tearsheet-navigation-bar",
})
export class CdsTearsheetNavigationBar extends CarbonElement<CDSTearsheetNavigationBar> {}

@Directive({
  selector: "cds-tearsheet-scroller",
})
export class CdsTearsheetScroller extends CarbonElement<CDSTearsheetScroller> {
  @Input() set align(value: string) {
    this.set("align", value);
  }
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set batchAction(value: boolean) {
    this.set("batchAction", value);
  }
  @Input() set buttonClassName(value: string) {
    this.set("buttonClassName", value);
  }
  @Input() set collapseText(value: string) {
    this.set("collapseText", value);
  }
  @Input() set dangerDescription(value: string) {
    this.set("dangerDescription", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set download(value: string) {
    this.set("download", value);
  }
  @Input() set expandText(value: string) {
    this.set("expandText", value);
  }
  @Input({ transform: flag }) set hasMainContent(value: boolean) {
    this.set("hasMainContent", value);
  }
  @Input() set href(value: string) {
    this.set("href", value);
  }
  @Input() set hreflang(value: string) {
    this.set("hreflang", value);
  }
  @Input({ transform: flag }) set isExpressive(value: boolean) {
    this.set("isExpressive", value);
  }
  @Input({ transform: flag }) set isSelected(value: boolean) {
    this.set("isSelected", value);
  }
  @Input() set kind(
    value:
      | "primary"
      | "secondary"
      | "tertiary"
      | "ghost"
      | "danger"
      | "danger-primary"
      | "danger-tertiary"
      | "danger-ghost",
  ) {
    this.set("kind", value);
  }
  @Input() set linkRole(value: string) {
    this.set("linkRole", value);
  }
  @Input({ transform: flag }) set openTooltip(value: boolean) {
    this.set("openTooltip", value);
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
  @Input() set tooltipAlignment(value: "left" | "" | "right") {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipPosition(value: "top" | "right" | "bottom" | "left") {
    this.set("tooltipPosition", value);
  }
  @Input() set tooltipText(value: string) {
    this.set("tooltipText", value);
  }
  @Input() set type(value: "button" | "reset" | "submit") {
    this.set("type", value);
  }
}

/** Events: cds-tearsheet-stack-connected, cds-tearsheet-stack-step-size-changed. */
@Directive({
  selector: "cds-tearsheet-stack",
})
export class CdsTearsheetStack extends CarbonElement<CDSTearsheetStack> {
  @Input() set stackStepSize(value: "sm" | "md" | "lg") {
    this.set("stackStepSize", value);
  }
}

/** Events: cds-tearsheet-summary-closed. */
@Directive({
  selector: "cds-tearsheet-summary-content",
})
export class CdsTearsheetSummaryContent extends CarbonElement<CDSTearsheetSummaryContent> {
  @Input({ transform: flag }) set isFlush(value: boolean) {
    this.set("isFlush", value);
  }
  @Input() set summaryPanelAriaLabel(value: string) {
    this.set("summaryPanelAriaLabel", value);
  }
  @Input({ transform: flag }) set summaryPanelOpen(value: boolean) {
    this.set("summaryPanelOpen", value);
  }
}

interface CdsTearsheetDom extends CDSTearsheet {
  addEventListener: KnownEvents;
}
interface CdsTearsheetBodyDom extends CDSTearsheetBody {
  addEventListener: KnownEvents;
}
interface CdsTearsheetFooterDom extends CDSTearsheetFooter {
  addEventListener: KnownEvents;
}
interface CdsTearsheetHeaderDom extends CDSTearsheetHeader {
  addEventListener: KnownEvents;
}
interface CdsTearsheetHeaderContentDom extends CDSTearsheetHeaderContent {
  addEventListener: KnownEvents;
}
interface CdsTearsheetInfluencerDom extends CDSTearsheetInfluencer {
  addEventListener: KnownEvents;
}
interface CdsTearsheetNavigationBarDom extends CDSTearsheetNavigationBar {
  addEventListener: KnownEvents;
}
interface CdsTearsheetScrollerDom extends CDSTearsheetScroller {
  addEventListener: KnownEvents;
}
interface CdsTearsheetStackDom extends CDSTearsheetStack {
  addEventListener: KnownEvents;
}
interface CdsTearsheetSummaryContentDom extends CDSTearsheetSummaryContent {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-tearsheet": CdsTearsheetDom;
    "cds-tearsheet-body": CdsTearsheetBodyDom;
    "cds-tearsheet-footer": CdsTearsheetFooterDom;
    "cds-tearsheet-header": CdsTearsheetHeaderDom;
    "cds-tearsheet-header-content": CdsTearsheetHeaderContentDom;
    "cds-tearsheet-influencer": CdsTearsheetInfluencerDom;
    "cds-tearsheet-navigation-bar": CdsTearsheetNavigationBarDom;
    "cds-tearsheet-scroller": CdsTearsheetScrollerDom;
    "cds-tearsheet-stack": CdsTearsheetStackDom;
    "cds-tearsheet-summary-content": CdsTearsheetSummaryContentDom;
  }
  interface HTMLElementEventMap {
    "cds-tearsheet-beingclosed": CustomEvent<unknown>;
    "cds-tearsheet-closed": CustomEvent<unknown>;
    "cds-tearsheet-collapse-change": CustomEvent<unknown>;
    "cds-tearsheet-header-close-button-clicked": CustomEvent<unknown>;
    "cds-tearsheet-header-collapse-change": CustomEvent<unknown>;
    "cds-tearsheet-influencer-closed": CustomEvent<unknown>;
    "cds-tearsheet-opened": CustomEvent<unknown>;
    "cds-tearsheet-stack-connected": CustomEvent<unknown>;
    "cds-tearsheet-stack-step-size-changed": CustomEvent<unknown>;
    "cds-tearsheet-summary-closed": CustomEvent<unknown>;
  }
}
