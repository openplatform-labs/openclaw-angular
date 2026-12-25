import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  prepareAttachmentFileIcon,
  type AttachmentFileVisualMode,
} from "@ui/pages/chat/components/chat-attachment-file-icon.ts";

/**
 * The picture of a file type: a small one beside a name, or a large sheet with the type on it.
 *
 *     <app-attachment-file-icon [filename]="name" [mimeType]="type" mode="preview-with-favicon" />
 */
@Component({
  selector: "app-attachment-file-icon",
  template: `
    @if (view().large) {
      <span class="chat-attachment-file-icon__overlay"></span>
    }
  `,
  host: {
    class: "chat-attachment-file-icon",
    "[class.chat-attachment-file-icon--unavailable]": "unavailable()",
    "[class.skeleton]": "loading()",
    "[attr.data-family]": "view().family",
    "[attr.data-mode]": "mode()",
    "[style]": "view().style",
    "aria-hidden": "true",
  },
  styleUrl: "./styles/attachment-file-icon.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentFileIcon {
  readonly filename = input.required<string>();
  readonly mimeType = input<string>();
  readonly mode = input<AttachmentFileVisualMode>("large-placeholder");
  readonly unavailable = input<boolean>();
  readonly loading = input<boolean>();

  protected readonly view = computed(() =>
    prepareAttachmentFileIcon({
      filename: this.filename(),
      mimeType: this.mimeType(),
      mode: this.mode(),
    }),
  );
}
