import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { AttachmentRemove } from "../../media/attachments/attachment-remove";
import {
  CompactAttachmentFile,
  type AttachmentFileView,
} from "../../media/attachments/compact-attachment-file";
import type { AttachmentTile } from "./attachment-preview";
import { createPastedTextLabel } from "./pasted-text";

/**
 * A long text that was pasted into the draft, named by its first words. It opens beside the chat,
 * and can go into the message field instead.
 *
 * Port of ui/src/pages/chat/components/chat-composer-pasted-text.tsx.
 */
@Component({
  selector: "app-composer-pasted-text",
  imports: [AttachmentRemove, CompactAttachmentFile],
  template: `
    <app-compact-attachment-file
      [file]="file()"
      [showTooltip]="false"
      [onOpen]="tile().actions.open"
    >
      <button
        class="chat-attachment-text-action"
        type="button"
        [disabled]="tile().actions.disabled"
        (click)="tile().actions.restore()"
      >
        {{ tile().actions.restoreLabel }}
      </button>
    </app-compact-attachment-file>
    <app-attachment-remove
      [label]="tile().actions.removeLabel"
      [disabled]="tile().actions.disabled"
      (click)="tile().actions.remove()"
    />
  `,
  host: {
    class: "chat-attachment-thumb chat-attachment-thumb--file chat-attachment-thumb--pasted-text",
  },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerPastedText {
  readonly tile = input.required<Extract<AttachmentTile, { kind: "pasted-text" }>>();

  private readonly label = createPastedTextLabel(computed(() => this.tile().source));
  protected readonly file = computed((): AttachmentFileView => ({
    name: this.label(),
    family: "text",
    detail: "",
  }));
}
