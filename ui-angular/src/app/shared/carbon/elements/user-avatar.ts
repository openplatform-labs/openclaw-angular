// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/user-avatar/index.js";
import { Directive, Input } from "@angular/core";
import type CDSUserAvatar from "@carbon/web-components/es/components/user-avatar/user-avatar.js";
import { CarbonElement, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-user-avatar",
})
export class CdsUserAvatar extends CarbonElement<CDSUserAvatar> {
  @Input() set backgroundColor(value: string) {
    this.set("backgroundColor", value);
  }
  @Input() set image(value: string) {
    this.set("image", value);
  }
  @Input() set imageDescription(value: string) {
    this.set("imageDescription", value);
  }
  @Input() set name(value: string) {
    this.set("name", value);
  }
  @Input() set size(value: string) {
    this.set("size", value);
  }
  @Input() set theme(value: unknown) {
    this.set("theme", value);
  }
  @Input() set tooltipAlignment(value: string) {
    this.set("tooltipAlignment", value);
  }
  @Input() set tooltipText(value: string) {
    this.set("tooltipText", value);
  }
}

interface CdsUserAvatarDom extends CDSUserAvatar {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-user-avatar": CdsUserAvatarDom;
  }
}
