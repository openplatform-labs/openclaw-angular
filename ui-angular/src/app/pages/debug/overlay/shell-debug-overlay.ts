import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import { DebugOverlay } from "./debug-overlay";
import { DebugOverlayElement } from "./debug-overlay.element";

/** The overlay, as the shell opens it. Load it with createShellPart() for the part "debug". */
@Component({
  selector: "app-shell-debug-overlay",
  imports: [DebugOverlay],
  template: "<openclaw-debug-overlay #overlay />",
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellDebugOverlay {
  private readonly frame = inject(ShellFrame);
  private readonly overlay = viewChild.required("overlay", { read: ElementRef<HTMLElement> });

  constructor() {
    effect((onCleanup) => {
      const element = this.overlay().nativeElement;
      if (element instanceof DebugOverlayElement) {
        onCleanup(untracked(() => this.frame.mountElement("debugOverlay", element)));
      }
    });
  }
}
