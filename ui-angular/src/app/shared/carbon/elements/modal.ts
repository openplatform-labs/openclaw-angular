// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/modal/index.js";
import { Directive, Input, output } from "@angular/core";
import type CDSModal from "@carbon/web-components/es/components/modal/modal.js";
import type CDSModalBody from "@carbon/web-components/es/components/modal/modal-body.js";
import type CDSModalBodyContent from "@carbon/web-components/es/components/modal/modal-body-content.js";
import type CDSModalCloseButton from "@carbon/web-components/es/components/modal/modal-close-button.js";
import type CDSModalFooter from "@carbon/web-components/es/components/modal/modal-footer.js";
import type CDSModalFooterButton from "@carbon/web-components/es/components/modal/modal-footer-button.js";
import type CDSModalHeader from "@carbon/web-components/es/components/modal/modal-header.js";
import type CDSModalHeading from "@carbon/web-components/es/components/modal/modal-heading.js";
import type CDSModalLabel from "@carbon/web-components/es/components/modal/modal-label.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-modal-beingclosed, cds-modal-closed, cds-modal-on-loadingsuccess. */
@Directive({
  selector: "cds-modal",
  host: { "(cds-modal-closed)": "openChange.emit(element.open)" },
})
export class CdsModal extends CarbonElement<CDSModal> {
  readonly openChange = output<boolean>();
  @Input({ transform: flag }) set alert(value: boolean) {
    this.set("alert", value);
  }
  @Input() set containerClass(value: string) {
    this.set("containerClass", value);
  }
  @Input({ transform: flag }) set enableDialogElement(value: boolean) {
    this.set("enableDialogElement", value);
  }
  @Input({ transform: flag }) set fullWidth(value: boolean) {
    this.set("fullWidth", value);
  }
  @Input({ transform: flag }) set hasScrollingContent(value: boolean) {
    this.set("hasScrollingContent", value);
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
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input({ transform: flag }) set preventClose(value: boolean) {
    this.set("preventClose", value);
  }
  @Input({ transform: flag }) set preventCloseOnClickOutside(value: boolean) {
    this.set("preventCloseOnClickOutside", value);
  }
  @Input({ transform: flag }) set shouldSubmitOnEnter(value: boolean) {
    this.set("shouldSubmitOnEnter", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-modal-body",
})
export class CdsModalBody extends CarbonElement<CDSModalBody> {}

@Directive({
  selector: "cds-modal-body-content",
})
export class CdsModalBodyContent extends CarbonElement<CDSModalBodyContent> {}

@Directive({
  selector: "cds-modal-close-button",
})
export class CdsModalCloseButton extends CarbonElement<CDSModalCloseButton> {
  @Input() set closeButtonLabel(value: string) {
    this.set("closeButtonLabel", value);
  }
}

@Directive({
  selector: "cds-modal-footer",
})
export class CdsModalFooter extends CarbonElement<CDSModalFooter> {
  @Input({ transform: flag }) set hasThreeButtons(value: boolean) {
    this.set("hasThreeButtons", value);
  }
}

@Directive({
  selector: "cds-modal-footer-button",
})
export class CdsModalFooterButton extends CarbonElement<CDSModalFooterButton> {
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
  selector: "cds-modal-header",
})
export class CdsModalHeader extends CarbonElement<CDSModalHeader> {}

@Directive({
  selector: "cds-modal-heading",
})
export class CdsModalHeading extends CarbonElement<CDSModalHeading> {}

@Directive({
  selector: "cds-modal-label",
})
export class CdsModalLabel extends CarbonElement<CDSModalLabel> {}

interface CdsModalDom extends CDSModal {
  addEventListener: KnownEvents;
}
interface CdsModalBodyDom extends CDSModalBody {
  addEventListener: KnownEvents;
}
interface CdsModalBodyContentDom extends CDSModalBodyContent {
  addEventListener: KnownEvents;
}
interface CdsModalCloseButtonDom extends CDSModalCloseButton {
  addEventListener: KnownEvents;
}
interface CdsModalFooterDom extends CDSModalFooter {
  addEventListener: KnownEvents;
}
interface CdsModalFooterButtonDom extends CDSModalFooterButton {
  addEventListener: KnownEvents;
}
interface CdsModalHeaderDom extends CDSModalHeader {
  addEventListener: KnownEvents;
}
interface CdsModalHeadingDom extends CDSModalHeading {
  addEventListener: KnownEvents;
}
interface CdsModalLabelDom extends CDSModalLabel {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-modal": CdsModalDom;
    "cds-modal-body": CdsModalBodyDom;
    "cds-modal-body-content": CdsModalBodyContentDom;
    "cds-modal-close-button": CdsModalCloseButtonDom;
    "cds-modal-footer": CdsModalFooterDom;
    "cds-modal-footer-button": CdsModalFooterButtonDom;
    "cds-modal-header": CdsModalHeaderDom;
    "cds-modal-heading": CdsModalHeadingDom;
    "cds-modal-label": CdsModalLabelDom;
  }
  interface HTMLElementEventMap {
    "cds-modal-beingclosed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-modal-closed": CustomEvent<{ triggeredBy: EventTarget | null }>;
    "cds-modal-on-loadingsuccess": CustomEvent<unknown>;
  }
}
