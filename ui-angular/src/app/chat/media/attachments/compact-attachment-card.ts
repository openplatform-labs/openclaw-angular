import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { openAttachmentCardFromClick } from "@ui/pages/chat/components/chat-attachment-card.ts";
import { attachmentContextCopyRef } from "@ui/pages/chat/components/chat-attachment-context-copy.ts";
import { ObserveElementDirective } from "./attachment-admission";
import { AttachmentCardHeader } from "./attachment-card-header";
import { AttachmentCardInputs } from "./attachment-card-inputs";

/**
 * A file as one row. A click beside its buttons plays or opens it.
 *
 *     <app-compact-attachment-card kind="document" [label]="name" [downloadHref]="href" [onExpand]="open" />
 *
 * `[elementRef]` gets the element for as long as it is there, for an admission near the viewport.
 *
 * Port of CompactAttachmentCard in ui/src/pages/chat/components/chat-attachment-card-solid.tsx.
 */
@Component({
  selector: "app-compact-attachment-card",
  imports: [AttachmentCardHeader],
  template: `
    <app-attachment-card-header
      visualMode="large-placeholder"
      [kind]="kind()"
      [label]="label()"
      [mimeType]="mimeType()"
      [sizeBytes]="sizeBytes()"
      [durationMs]="durationMs()"
      [downloadHref]="downloadHref()"
      [downloadPending]="downloadPending()"
      [downloadPendingFocusable]="downloadPendingFocusable()"
      [loading]="loading()"
      [expandLabel]="expandLabel()"
      [voiceNote]="voiceNote()"
      [onPlay]="onPlay()"
      [onDownload]="onDownload()"
      [onExpand]="onExpand()"
    />
  `,
  hostDirectives: [
    { directive: ObserveElementDirective, inputs: ["appObserveElement: elementRef"] },
  ],
  host: {
    class: "chat-assistant-attachment-card chat-assistant-attachment-card--compact",
    "[attr.data-openable]": 'opens() ? "" : null',
    "(click)": "clicked($event)",
    "(focusin)": "cardFocus.emit()",
  },
  styleUrls: ["./styles/attachment-card.css", "./styles/attachment-card-actions.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompactAttachmentCard extends AttachmentCardInputs {
  /** The focus came into the card. Asks for the address of a file that waits for it. */
  readonly cardFocus = output();

  private readonly header = viewChild.required(AttachmentCardHeader);
  readonly downloadLink = computed(() => this.header().downloadLink());
  protected readonly opens = computed(() => this.onPlay() ?? this.onExpand());

  constructor() {
    super();
    attachmentContextCopyRef(() => ({
      name: this.label(),
      href: this.onDownload() || this.downloadPending() ? undefined : this.downloadHref(),
    }))(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }

  protected clicked(event: MouseEvent): void {
    openAttachmentCardFromClick(event, this.opens());
  }
}
