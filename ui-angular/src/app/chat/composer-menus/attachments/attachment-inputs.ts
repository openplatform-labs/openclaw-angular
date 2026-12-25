import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { uploadsEnabled } from "@ui/lib/uploads.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { ChatAttachmentInputHandle } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import { appendChatAttachmentFiles } from "@ui/pages/chat/components/chat-attachments.ts";
import { createAttachmentFields } from "./attachment-fields";
import { ChatCameraCapture } from "./chat-camera-capture";

/** The hidden file fields and the camera of a composer. */
@Component({
  selector: "app-attachment-fields",
  imports: [ChatCameraCapture],
  template: `
    <openclaw-chat-camera-capture
      [disabled]="cameraDisabled()"
      [readSignal]="readSignal()"
      [onCapture]="addPhoto"
      [onNativeCapture]="openCamera"
      [onUpload]="openPhotos"
    />
    @for (kind of fields.kinds; track kind) {
      @let field = fields.field(kind);
      <input
        #file
        type="file"
        tabindex="-1"
        aria-hidden="true"
        [class]="'agent-chat__' + kind + '-input'"
        [attr.accept]="field.accept"
        [multiple]="field.multiple"
        [attr.capture]="field.capture"
        [disabled]="!!controls().disabled"
        (click)="fields.click(kind, $event)"
        (cancel)="fields.cancel(kind)"
        (change)="fields.change(kind, $event)"
      />
    }
  `,
  host: { "[style.display]": '"contents"' },
  styleUrl: "./styles/attachment-inputs.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AttachmentFieldElements {
  readonly controls = input.required<ChatAttachmentControlsProps>();
  readonly inputHandle = input.required<ChatAttachmentInputHandle>();

  protected readonly fields = createAttachmentFields(this.controls);
  protected readonly readSignal = computed(() => {
    const { readSignal, attachmentReads } = this.controls();
    return readSignal ?? attachmentReads?.readSignal;
  });
  protected readonly cameraDisabled = computed(
    () => Boolean(this.controls().disabled) || this.controls().cameraActive === false,
  );
  private readonly camera = viewChild.required(ChatCameraCapture);
  private readonly files = viewChildren<ElementRef<HTMLInputElement>>("file");

  constructor() {
    effect((onCleanup) => {
      const camera = this.camera();
      const inputs = Object.fromEntries(
        this.files().map(({ nativeElement }, index) => [this.fields.kinds[index], nativeElement]),
      );
      const handle = this.inputHandle();
      onCleanup(untracked(() => handle.bindInputs({ inputs, camera })));
    });
  }

  protected readonly addPhoto = (file: File) => {
    const controls = this.controls();
    if (!controls.disabled) {
      appendChatAttachmentFiles([file], controls);
    }
  };
  protected readonly openCamera = () => this.openField("camera");
  protected readonly openPhotos = () => this.openField("photo");

  private openField(kind: "camera" | "photo"): void {
    if (!this.controls().disabled) {
      this.inputHandle().openNative(kind);
    }
  }
}

/**
 * Where the files of a composer come from. A menu opens them through the handle:
 *
 *     <app-chat-attachment-inputs [controls]="controls()" [inputHandle]="handle" />
 *     handle.open("file")
 *
 * Nothing while uploads are off, and then `open` returns false.
 *
 * Port of ui/src/pages/chat/components/chat-attachment-inputs.tsx.
 */
@Component({
  selector: "app-chat-attachment-inputs",
  imports: [AttachmentFieldElements],
  template: `
    @if (enabled()) {
      <app-attachment-fields [controls]="controls()" [inputHandle]="inputHandle()" />
    }
  `,
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAttachmentInputs {
  readonly controls = input.required<ChatAttachmentControlsProps>();
  readonly inputHandle = input.required<ChatAttachmentInputHandle>();
  protected readonly enabled = computed(() => uploadsEnabled(this.controls().uploadConfig));
}
