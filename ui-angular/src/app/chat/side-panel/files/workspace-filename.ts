import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { splitWorkspaceFilename } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { useWorkspaceStyles } from "./side-file-styles";

/** The name of a file. When it does not fit, the stem fades out and the extension stays. */
@Component({
  selector: "app-workspace-filename",
  template: `<span #stem class="workspace-desktop__stem">{{ parts().stem }}</span
    ><span>{{ parts().extension }}</span>`,
  host: { class: "workspace-desktop__filename" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceFilename {
  readonly name = input.required<string>();

  protected readonly parts = computed(() => splitWorkspaceFilename(this.name()));
  private readonly stem = viewChild.required<ElementRef<HTMLElement>>("stem");

  constructor() {
    useWorkspaceStyles();
    afterRenderEffect(() => {
      this.parts();
      this.measure();
    });
    createResizeObserver(
      () => [this.stem().nativeElement],
      () => this.measure(),
    );
    const stopFonts = observeFontLoading(inject(DOCUMENT).fonts, () => this.measure());
    inject(DestroyRef).onDestroy(() => {
      cancelLayout(this);
      stopFonts();
    });
  }

  /** All names of the page are read before one is written to. */
  private measure(): void {
    scheduleLayout(this, () => {
      const stem = this.stem().nativeElement;
      const isOverflowing = stem.scrollWidth > stem.clientWidth;
      return () => stem.classList.toggle("is-overflowed", isOverflowing);
    });
  }
}
