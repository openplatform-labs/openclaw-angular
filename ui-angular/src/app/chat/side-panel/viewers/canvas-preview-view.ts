import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { createCanvasPreview } from "./canvas-preview";
import { DETAIL_PANEL } from "./detail-context";

const LOADER_FRAME = lazyComponent(() =>
  import("../../tools/rich-cards/widgets/loader-canvas-frame").then((m) => m.LoaderCanvasFrame),
);

/** A canvas document. Source: CanvasPreview in chat-sidebar-content.tsx. */
@Component({
  selector: "div[appCanvasPreview]",
  imports: [ChatImportBoundary],
  template: `
    @if (loaderInputs(); as inputs) {
      <app-chat-import-boundary [source]="loaderFrame" [inputs]="inputs" />
    }
  `,
  host: { class: "chat-tool-card__preview-panel", "data-side": "front" },
  styleUrls: ["../../tools/rich-cards/styles/widget-card.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanvasPreviewView {
  readonly content = input.required<Extract<SidebarContent, { kind: "canvas" }>>({
    alias: "appCanvasPreview",
  });
  readonly title = input.required<string>();

  private readonly surface = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly props = inject(DETAIL_PANEL).props;
  protected readonly loaderFrame = LOADER_FRAME;
  private readonly view = createCanvasPreview(
    () => {
      const { canvasPluginSurfaceUrl, embedSandboxMode, allowExternalEmbedUrls } = this.props();
      return {
        content: this.content(),
        title: this.title(),
        canvasPluginSurfaceUrl,
        embedSandboxMode,
        allowExternalEmbedUrls,
      };
    },
    () => this.surface,
  );
  protected readonly loaderInputs = computed(() => {
    const view = this.view();
    return view.kind === "loader"
      ? {
          src: view.src,
          title: this.title(),
          sandbox: view.sandbox,
          height: this.content().preferredHeight,
        }
      : null;
  });
}
