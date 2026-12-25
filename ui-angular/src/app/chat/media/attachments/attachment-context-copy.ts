import { Directive, ElementRef, inject, input } from "@angular/core";
import { attachmentContextCopyRef } from "@ui/pages/chat/components/chat-attachment-context-copy.ts";

export type AttachmentContextCopy = {
  readonly name: string;
  /** Undefined while there is nothing to open. */
  readonly href?: string;
};

/** What the context menu of the transcript copies for this file: its name and its address. */
@Directive({ selector: "[appAttachmentContextCopy]" })
export class AttachmentContextCopyDirective {
  readonly appAttachmentContextCopy = input.required<AttachmentContextCopy | null>();

  constructor() {
    attachmentContextCopyRef(() => this.appAttachmentContextCopy())(
      inject<ElementRef<Element>>(ElementRef).nativeElement,
    );
  }
}
