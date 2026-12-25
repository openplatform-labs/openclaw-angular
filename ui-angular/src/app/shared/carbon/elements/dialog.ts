// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/dialog/index.js";
import { Directive, Input } from "@angular/core";
import type CDSDialog from "@carbon/web-components/es/components/dialog/dialog.js";
import type CDSDialogBody from "@carbon/web-components/es/components/dialog/dialog-body.js";
import type CDSDialogCloseButton from "@carbon/web-components/es/components/dialog/dialog-close-button.js";
import type CDSDialogControls from "@carbon/web-components/es/components/dialog/dialog-controls.js";
import type CDSDialogFooter from "@carbon/web-components/es/components/dialog/dialog-footer.js";
import type CDSDialogFooterButton from "@carbon/web-components/es/components/dialog/dialog-footer-button.js";
import type CDSDialogHeader from "@carbon/web-components/es/components/dialog/dialog-header.js";
import type CDSDialogSubtitle from "@carbon/web-components/es/components/dialog/dialog-subtitle.js";
import type CDSDialogTitle from "@carbon/web-components/es/components/dialog/dialog-title.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-dialog-beingclosed, cds-dialog-closed, cds-dialog-on-loadingsuccess. */
@Directive({
  selector: "cds-dialog",
})
export class CdsDialog extends CarbonElement<CDSDialog> {
  @Input({ transform: flag }) set alert(value: boolean) {
    this.set("alert", value);
  }
  @Input() set ariaDescribedBy(value: null | string) {
    this.set("ariaDescribedBy", value);
  }
  @Input() set ariaLabelledBy(value: null | string) {
    this.set("ariaLabelledBy", value);
  }
  @Input() set loadingDescription(value: string) {
    this.set("loadingDescription", value);
  }
  @Input() set loadingIconDescription(value: string) {
    this.set("loadingIconDescription", value);
  }
  @Input() set loadingStatus(value: "inactive" | "active" | "finished" | "error") {
    this.set("loadingStatus", value);
  }
  @Input() set loadingSuccessDelay(value: number) {
    this.set("loadingSuccessDelay", value);
  }
  @Input({ transform: flag }) set managedFocus(value: boolean) {
    this.set("managedFocus", value);
  }
  @Input({ transform: flag }) set modal(value: boolean) {
    this.set("modal", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set preventClose(value: boolean) {
    this.set("preventClose", value);
  }
  @Input({ transform: flag }) set preventCloseOnClickOutside(value: boolean) {
    this.set("preventCloseOnClickOutside", value);
  }
}

@Directive({
  selector: "cds-dialog-body",
})
export class CdsDialogBody extends CarbonElement<CDSDialogBody> {}

@Directive({
  selector: "cds-dialog-close-button",
})
export class CdsDialogCloseButton extends CarbonElement<CDSDialogCloseButton> {
  @Input() set closeButtonLabel(value: string) {
    this.set("closeButtonLabel", value);
  }
}

@Directive({
  selector: "cds-dialog-controls",
})
export class CdsDialogControls extends CarbonElement<CDSDialogControls> {}

@Directive({
  selector: "cds-dialog-footer",
})
export class CdsDialogFooter extends CarbonElement<CDSDialogFooter> {
  @Input({ transform: flag }) set hasThreeButtons(value: boolean) {
    this.set("hasThreeButtons", value);
  }
}

@Directive({
  selector: "cds-dialog-footer-button",
})
export class CdsDialogFooterButton extends CarbonElement<CDSDialogFooterButton> {
  @Input({ transform: flag }) set autoalign(value: boolean) {
    this.set("autoalign", value);
  }
  @Input({ transform: flag }) set batchAction(value: boolean) {
    this.set("batchAction", value);
  }
  @Input() set buttonClassName(value: string) {
    this.set("buttonClassName", value);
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
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl" | "2xl") {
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

@Directive({
  selector: "cds-dialog-header",
})
export class CdsDialogHeader extends CarbonElement<CDSDialogHeader> {}

@Directive({
  selector: "cds-dialog-subtitle",
})
export class CdsDialogSubtitle extends CarbonElement<CDSDialogSubtitle> {}

@Directive({
  selector: "cds-dialog-title",
})
export class CdsDialogTitle extends CarbonElement<CDSDialogTitle> {}

interface CdsDialogDom extends CDSDialog {
  addEventListener: KnownEvents;
}
interface CdsDialogBodyDom extends CDSDialogBody {
  addEventListener: KnownEvents;
}
interface CdsDialogCloseButtonDom extends CDSDialogCloseButton {
  addEventListener: KnownEvents;
}
interface CdsDialogControlsDom extends CDSDialogControls {
  addEventListener: KnownEvents;
}
interface CdsDialogFooterDom extends CDSDialogFooter {
  addEventListener: KnownEvents;
}
interface CdsDialogFooterButtonDom extends CDSDialogFooterButton {
  addEventListener: KnownEvents;
}
interface CdsDialogHeaderDom extends CDSDialogHeader {
  addEventListener: KnownEvents;
}
interface CdsDialogSubtitleDom extends CDSDialogSubtitle {
  addEventListener: KnownEvents;
}
interface CdsDialogTitleDom extends CDSDialogTitle {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-dialog": CdsDialogDom;
    "cds-dialog-body": CdsDialogBodyDom;
    "cds-dialog-close-button": CdsDialogCloseButtonDom;
    "cds-dialog-controls": CdsDialogControlsDom;
    "cds-dialog-footer": CdsDialogFooterDom;
    "cds-dialog-footer-button": CdsDialogFooterButtonDom;
    "cds-dialog-header": CdsDialogHeaderDom;
    "cds-dialog-subtitle": CdsDialogSubtitleDom;
    "cds-dialog-title": CdsDialogTitleDom;
  }
  interface HTMLElementEventMap {
    "cds-dialog-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-dialog-closed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-dialog-on-loadingsuccess": CustomEvent<unknown>;
  }
}
