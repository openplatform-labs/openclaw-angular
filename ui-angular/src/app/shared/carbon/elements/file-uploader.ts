// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/file-uploader/index.js";
import { Directive, Input } from "@angular/core";
import type CDSFileUploader from "@carbon/web-components/es/components/file-uploader/file-uploader.js";
import type CDSFileUploaderButton from "@carbon/web-components/es/components/file-uploader/file-uploader-button.js";
import type CDSFileUploaderDropContainer from "@carbon/web-components/es/components/file-uploader/file-uploader-drop-container.js";
import type CDSFileUploaderItem from "@carbon/web-components/es/components/file-uploader/file-uploader-item.js";
import type CDSFileUploaderSkeleton from "@carbon/web-components/es/components/file-uploader/file-uploader-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-file-uploader",
})
export class CdsFileUploader extends CarbonElement<CDSFileUploader> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set labelDescription(value: string) {
    this.set("labelDescription", value);
  }
  @Input() set labelTitle(value: string) {
    this.set("labelTitle", value);
  }
}

/** Events: cds-file-uploader-button-changed. */
@Directive({
  selector: "cds-file-uploader-button",
})
export class CdsFileUploaderButton extends CarbonElement<CDSFileUploaderButton> {
  @Input() set accept(value: string) {
    this.set("accept", value);
  }
  @Input() set buttonKind(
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
    this.set("buttonKind", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set multiple(value: boolean) {
    this.set("multiple", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg" | "xl" | "2xl") {
    this.set("size", value);
  }
}

/** Events: cds-file-uploader-drop-container-changed. */
@Directive({
  selector: "cds-file-uploader-drop-container",
})
export class CdsFileUploaderDropContainer extends CarbonElement<CDSFileUploaderDropContainer> {
  @Input() set accept(value: string) {
    this.set("accept", value);
  }
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set multiple(value: boolean) {
    this.set("multiple", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
}

/** Slots: validity-message, validity-message-supplement. Events: cds-file-uploader-item-beingdeleted, cds-file-uploader-item-deleted. */
@Directive({
  selector: "cds-file-uploader-item",
})
export class CdsFileUploaderItem extends CarbonElement<CDSFileUploaderItem> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input() set errorSubject(value: string) {
    this.set("errorSubject", value);
  }
  @Input() set iconDescription(value: string) {
    this.set("iconDescription", value);
  }
  @Input({ transform: flag }) set invalid(value: boolean) {
    this.set("invalid", value);
  }
  @Input() set size(value: "xs" | "sm" | "md" | "lg") {
    this.set("size", value);
  }
  @Input() set state(value: "uploading" | "complete" | "edit") {
    this.set("state", value);
  }
}

@Directive({
  selector: "cds-file-uploader-skeleton",
})
export class CdsFileUploaderSkeleton extends CarbonElement<CDSFileUploaderSkeleton> {}

interface CdsFileUploaderDom extends CDSFileUploader {
  addEventListener: KnownEvents;
}
interface CdsFileUploaderButtonDom extends CDSFileUploaderButton {
  addEventListener: KnownEvents;
}
interface CdsFileUploaderDropContainerDom extends CDSFileUploaderDropContainer {
  addEventListener: KnownEvents;
}
interface CdsFileUploaderItemDom extends CDSFileUploaderItem {
  addEventListener: KnownEvents;
}
interface CdsFileUploaderSkeletonDom extends CDSFileUploaderSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-file-uploader": CdsFileUploaderDom;
    "cds-file-uploader-button": CdsFileUploaderButtonDom;
    "cds-file-uploader-drop-container": CdsFileUploaderDropContainerDom;
    "cds-file-uploader-item": CdsFileUploaderItemDom;
    "cds-file-uploader-skeleton": CdsFileUploaderSkeletonDom;
  }
  interface HTMLElementEventMap {
    "cds-file-uploader-button-changed": CustomEvent<unknown>;
    "cds-file-uploader-drop-container-changed": CustomEvent<unknown>;
    "cds-file-uploader-item-beingdeleted": CustomEvent<unknown>;
    "cds-file-uploader-item-deleted": CustomEvent<unknown>;
  }
}
