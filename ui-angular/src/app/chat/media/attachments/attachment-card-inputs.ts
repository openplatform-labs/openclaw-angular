import { Directive, input } from "@angular/core";
import type { AttachmentCardHeaderOptions } from "@ui/pages/chat/components/chat-attachment-card.ts";

/** What every card of a file knows about the file, and what can be done with it. */
@Directive()
export abstract class AttachmentCardInputs {
  readonly kind = input.required<AttachmentCardHeaderOptions["kind"]>();
  readonly label = input.required<string>();
  readonly mimeType = input<string>();
  readonly sizeBytes = input<number>();
  readonly durationMs = input<number>();
  readonly downloadHref = input<string>();
  /** The address of the file is not known yet. */
  readonly downloadPending = input<boolean>();
  /** The waiting link can get the focus, which asks for the address. */
  readonly downloadPendingFocusable = input<boolean>();
  readonly loading = input<boolean>();
  readonly expandLabel = input<string>();
  readonly voiceNote = input<boolean>();
  // A button is only there with its function.
  readonly onPlay = input<() => void>();
  /** Downloads in code. Without it `downloadHref` is a link. */
  readonly onDownload = input<() => void>();
  readonly onExpand = input<() => void>();
}
