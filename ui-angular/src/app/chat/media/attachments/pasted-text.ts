import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { AttachmentAdmission } from "./attachment-admission";
import { AttachmentPreviewChip } from "./attachment-preview-chip";
import { createPastedTextLabel } from "./pasted-text-label";

/**
 * A long text that was pasted into a sent message, named by its first words.
 *
 * Port of ui/src/pages/chat/components/chat-pasted-text.tsx. The one of a draft is
 * ComposerPastedText in chat/composer-menus/attachments.
 */
@Component({
  selector: "openclaw-chat-pasted-text",
  imports: [AttachmentPreviewChip],
  template: `
    <app-attachment-preview-chip
      [label]="label()"
      [icon]="icons.fileText"
      [elementRef]="admission()?.observeElement"
      (chipClick)="onOpen()?.()"
      (reveal)="admission()?.onAdmit()"
    />
  `,
  host: { "[style.display]": '"contents"' },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPastedText {
  readonly src = input<string>();
  readonly sizeBytes = input<number>();
  /** Another text, chat or session starts without the words of the last one. */
  readonly scope = input.required<string>();
  readonly onOpen = input<() => void>();
  readonly admission = input<AttachmentAdmission>();

  protected readonly icons = iconData;
  protected readonly label = createPastedTextLabel(
    computed(() => ({ src: this.src(), sizeBytes: this.sizeBytes(), scope: this.scope() })),
  );
}
