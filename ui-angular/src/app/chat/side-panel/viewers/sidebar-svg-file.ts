import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { DETAIL_PANEL } from "./detail-context";
import { svgFileImage } from "./image-view";
import { SidebarFile } from "./sidebar-file";
import { SidebarImage } from "./sidebar-image";

/** An SVG file on the desktop: as an image, and as its source while it is read or edited. */
@Component({
  selector: "div[appSidebarSvgFile]",
  imports: [SidebarFile, SidebarImage],
  template: `
    <div class="sidebar-svg-file__view" [hidden]="!showsImage()">
      <section
        [appSidebarImage]="image()"
        [onOpenImage]="onOpenImage()"
        [onEdit]="content().edit ? edit : undefined"
        [onViewSource]="viewSource"
      ></section>
    </div>
    <div class="sidebar-svg-file__view" [hidden]="showsImage()">
      <section [appSidebarFile]="content()"></section>
    </div>
  `,
  host: { class: "sidebar-svg-file" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarSvgFile {
  readonly content = input.required<FileSidebarContent>({ alias: "appSidebarSvgFile" });

  private readonly context = inject(DETAIL_PANEL);
  private readonly panel = this.context.panel;
  protected readonly onOpenImage = computed(() => this.context.props().onOpenImage ?? undefined);
  /** The picture follows the saved text, not each key press. */
  protected readonly image = computed(() =>
    svgFileImage(this.content(), this.panel.edit.savedText()),
  );
  protected readonly showsImage = computed(
    () => this.panel.presentation.readingMode() === "preview" && !this.panel.edit.editing(),
  );
  protected readonly edit = () => void this.panel.edit.edit();
  protected readonly viewSource = () => this.panel.presentation.setReadingMode("highlighted");
}
