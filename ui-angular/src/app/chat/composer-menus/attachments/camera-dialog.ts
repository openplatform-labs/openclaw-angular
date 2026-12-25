import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsSelect, CdsSelectItem } from "../../../shared/carbon/elements/select";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import type { CameraCapture } from "./camera-capture";

/** The dialog of ChatCameraCapture, which loads it when the camera is asked for. */
@Component({
  selector: "app-camera-dialog",
  imports: [
    Button,
    CdsSelect,
    CdsSelectItem,
    DialogHeader,
    IconDirective,
    ModalActions,
    ModalDialog,
    TranslatePipe,
  ],
  templateUrl: "./camera-dialog.html",
  styleUrl: "./styles/camera-capture.css",
  host: { "[style.display]": '"contents"' },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CameraDialog {
  readonly camera = input.required<CameraCapture>();

  protected readonly icons = iconData;
  protected readonly view = computed(() => this.camera().view());
  protected readonly selectedCamera = computed(
    () => this.view()?.cameras.find(({ selected }) => selected)?.id ?? "",
  );
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>("video");
  private readonly cancel = viewChild<string, ElementRef<HTMLButtonElement>>("cancel", {
    read: ElementRef,
  });
  protected readonly cancelButton = () => this.cancel()?.nativeElement ?? null;

  constructor() {
    effect((onCleanup) => {
      const video = this.video()?.nativeElement;
      const camera = this.camera();
      if (video) {
        onCleanup(untracked(() => camera.attachVideo(video)));
      }
    });
  }
}
