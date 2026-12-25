import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { isStaleChunkImportError } from "@ui/app/stale-chunk-reload.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { openResolvedImage } from "@ui/pages/chat/components/chat-image-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { CanvasPreviewView } from "./canvas-preview-view";
import { DETAIL_PANEL } from "./detail-context";
import { attachToSessionAction } from "./file-actions";
import { SidebarFileMobileImageControls, SidebarFileMobileRail } from "./file-mobile-controls";
import { SidebarAttachment } from "./sidebar-attachment";
import { SidebarFile } from "./sidebar-file";
import { SidebarFileFallback } from "./sidebar-file-fallback";
import { SidebarImage } from "./sidebar-image";
import { SidebarMarkdown } from "./sidebar-markdown";
import { McpAppSidebarTarget, SidebarMcpApp } from "./sidebar-mcp-app";
import { SidebarSvgFile } from "./sidebar-svg-file";

registerEnglishCatalog(registerChatMediaEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

const SESSION_DIFF = lazyComponent(() =>
  import("../diff/session-diff-panel").then((m) => m.SessionDiffPanel),
);

/** Whatever the detail panel shows, with its title bar. Source: SidebarPanel in chat-sidebar-content.tsx. */
@Component({
  selector: "app-sidebar-panel",
  imports: [
    Button,
    CanvasPreviewView,
    ChatImportBoundary,
    IconButton,
    LazyViewError,
    McpAppSidebarTarget,
    SidebarAttachment,
    SidebarFile,
    SidebarFileFallback,
    SidebarFileMobileImageControls,
    SidebarFileMobileRail,
    SidebarImage,
    SidebarMarkdown,
    SidebarMcpApp,
    SidebarSvgFile,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-panel.html",
  host: { "[style.display]": "'contents'" },
  styleUrls: [
    "./styles/sidebar-panel.css",
    "./styles/file-view.css",
    "./styles/file-reader.css",
    "./styles/file-image.css",
    "./styles/file-mobile.css",
    "../../tools/rich-cards/styles/widget-card.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPanel {
  protected readonly context = inject(DETAIL_PANEL);
  protected readonly panel = this.context.panel;
  protected readonly mobile = this.context.mobile;
  protected readonly icons = { close: iconData.x };
  protected readonly props = this.context.props;
  protected readonly content = this.panel.content;
  protected readonly view = this.panel.view;
  protected readonly mobileMedia = computed(() => {
    const kind = this.content()?.kind;
    return this.mobile() && (kind === "image" || kind === "attachment");
  });
  protected readonly mobileReader = computed(
    () => this.mobileMedia() || (this.mobile() && this.content()?.kind === "file"),
  );
  protected readonly failure = computed(() => {
    const error = this.panel.error();
    return error && { error, stale: isStaleChunkImportError(error) };
  });
  /** These fill the panel to its edges. */
  protected readonly flush = computed(() => {
    const content = this.content();
    return (
      !this.failure() &&
      (content?.kind === "attachment" ||
        content?.kind === "canvas" ||
        content?.kind === "mcp-app" ||
        (content?.kind === "mcp-app-preview" && Boolean(content.view)))
    );
  });
  protected readonly attachActions = computed(() =>
    attachToSessionAction(this.panel.attachment),
  );
  protected readonly hasRawText = computed(() => Boolean(this.content()?.rawText?.trim()));
  protected readonly openImage = computed(() => this.props().onOpenImage ?? undefined);

  protected readonly sessionDiff = SESSION_DIFF;
  protected readonly sessionDiffInputs = computed(() => {
    const content = this.content();
    if (content?.kind !== "session-diff") {
      return undefined;
    }
    const { presentation } = content;
    const { panelPresentation, panelActive, onScrollPortRef, execNode, onRevealInWorkspace } =
      this.props();
    return {
      onScrollPortRef,
      mobile:
        panelPresentation === undefined
          ? (presentation?.mobile ?? null)
          : panelPresentation === "mobile",
      active: panelActive ?? presentation?.active ?? true,
      openFileView: presentation?.openFileView ?? null,
      canEditFile: content.canEditFile ?? null,
      onOpenMobilePage: presentation?.onOpenMobilePage ?? null,
      scopeRequest: presentation?.scopeRequest ?? null,
      onResult: content.onResult ?? null,
      owner: content.owner,
      loader: content.load,
      loadFileText: content.loadFileText ?? null,
      execNode: execNode ?? null,
      openFile: content.openFile ?? null,
      revealFile: onRevealInWorkspace ?? null,
    };
  });

  protected readonly expand = () => {
    const content = this.content();
    if (content?.kind === "image") {
      openResolvedImage(this.openImage(), content.src, this.panel.title());
    }
  };
}
