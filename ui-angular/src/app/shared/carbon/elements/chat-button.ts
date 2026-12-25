// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/chat-button/index.js";
import { Directive, Input } from "@angular/core";
import type CDSChatButton from "@carbon/web-components/es/components/chat-button/chat-button.js";
import type CDSChatButtonSkeleton from "@carbon/web-components/es/components/chat-button/chat-button-skeleton.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

@Directive({
  selector: "cds-chat-button",
})
export class CdsChatButton extends CarbonElement<CDSChatButton> {
  @Input({ transform: flag }) set disabled(value: boolean) {
    this.set("disabled", value);
  }
  @Input({ transform: flag }) set isQuickAction(value: boolean) {
    this.set("isQuickAction", value);
  }
  @Input({ transform: flag }) set isSelected(value: boolean) {
    this.set("isSelected", value);
  }
  @Input() set kind(value: "primary" | "secondary" | "tertiary" | "ghost" | "danger") {
    this.set("kind", value);
  }
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

@Directive({
  selector: "cds-chat-button-skeleton",
})
export class CdsChatButtonSkeleton extends CarbonElement<CDSChatButtonSkeleton> {
  @Input() set size(value: "sm" | "md" | "lg") {
    this.set("size", value);
  }
}

interface CdsChatButtonDom extends CDSChatButton {
  addEventListener: KnownEvents;
}
interface CdsChatButtonSkeletonDom extends CDSChatButtonSkeleton {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-chat-button": CdsChatButtonDom;
    "cds-chat-button-skeleton": CdsChatButtonSkeletonDom;
  }
}
