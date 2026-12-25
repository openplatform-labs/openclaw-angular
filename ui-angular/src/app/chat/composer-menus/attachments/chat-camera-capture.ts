import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  untracked,
} from "@angular/core";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { LazyElementModal } from "../../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../../shared/ui/lazy-view-error";
import { createCameraCapture } from "./camera-capture";

const dialog = lazyComponent(() => import("./camera-dialog").then((module) => module.CameraDialog));

/**
 * Takes a photo with the camera of the computer in a dialog. On Android it opens the camera of the
 * device instead.
 *
 *     <openclaw-chat-camera-capture #camera [readSignal]="signal" [onCapture]="add" [onUpload]="pick" />
 *     camera.show()
 *
 * The photo goes to the functions of the time when the dialog opened. Without `onNativeCapture`
 * that way is not offered.
 *
 * Port of ui/src/pages/chat/components/chat-camera-capture.tsx.
 */
@Component({
  selector: "openclaw-chat-camera-capture",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @if (shown()) {
      @if (component(); as component) {
        <ng-container *ngComponentOutlet="component; inputs: { camera }" />
      } @else {
        <openclaw-lazy-element-modal
          [state]="loading()"
          (retry)="retry()"
          (dismiss)="camera.close()"
        />
      }
    }
  `,
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCameraCapture {
  readonly disabled = input(false);
  /** Of the draft. Another one closes the dialog, as does its end. */
  readonly readSignal = input<AbortSignal>();
  readonly onCapture = input<(file: File) => void>();
  readonly onUpload = input<() => void>();
  readonly onNativeCapture = input<() => void>();

  protected readonly camera = createCameraCapture({
    disabled: this.disabled,
    readSignal: this.readSignal,
    targets: () => ({
      capture: this.onCapture(),
      upload: this.onUpload(),
      nativeCapture: this.onNativeCapture(),
    }),
  });
  protected readonly shown = computed(() => this.camera.view() !== null);
  protected readonly component = dialog.component;
  protected readonly loading = computed((): LazyElementState => {
    const element = { label: t("chat.camera.title") };
    const failure = dialog.failure();
    return failure ? { status: "error", element, ...failure } : { status: "loading", element };
  });

  constructor() {
    effect(() => {
      if (this.shown()) {
        untracked(dialog.load);
      }
    });
  }

  show(): void {
    this.camera.show();
  }

  protected retry(): void {
    if (dialog.failure()?.stale) {
      void retryStaleChunkReloadWhenReachable();
    } else {
      dialog.load();
    }
  }
}
