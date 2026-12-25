import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  effect,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { isStaleChunkImportError } from "@ui/app/stale-chunk-reload.ts";
import { iconData } from "@ui/components/icon-data.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerCodeBlocksEnglish } from "@ui/i18n/locales/en-code-blocks.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { observeFileScroll } from "@ui/pages/chat/components/chat-file-scroll.ts";
import { openResolvedImage } from "@ui/pages/chat/components/chat-image-presentation.ts";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import {
  FileDownloadButton,
  HtmlPreview,
  HtmlPreviewSourceFallback,
} from "../../media/previews";
import { DETAIL_PANEL } from "./detail-context";
import { DetailElementDirective } from "./detail-element.directive";
import { DesktopFileChrome } from "./desktop-file-chrome";
import { FileActionButton } from "./file-action-button";
import { copyAction, mobileFileMenu } from "./file-actions";
import { FileAppCatalog } from "./file-app-catalog";
import { SidebarFileMobileRail, SidebarFileMobileTextControls } from "./file-mobile-controls";
import { ChatSidebarEditorMenu } from "./sidebar-editor-menu";

registerEnglishCatalog(registerCodeBlocksEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

/** The rendered markdown of a file. */
@Component({
  selector: "app-file-markdown",
  imports: [MarkdownView],
  template: `
    @if (markdown(); as markdown) {
      <div #scroll class="sidebar-file-view__markdown-scroll">
        <article
          #article
          class="sidebar-file-view__markdown"
          (pointerup)="panel.selectText($event)"
          (keyup)="panel.selectText($event)"
        >
          <app-markdown-view
            variant="document"
            [source]="markdown.content"
            [options]="markdown.options"
            (imageOpen)="openImage($event)"
          />
        </article>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FileMarkdown {
  private readonly context = inject(DETAIL_PANEL);
  private readonly scroll = viewChild<ElementRef<HTMLElement>>("scroll");
  private readonly article = viewChild<ElementRef<HTMLElement>>("article");
  protected readonly panel = this.context.panel;
  protected readonly markdown = this.context.panel.markdown;

  constructor() {
    const { props, mobile } = this.context;
    const onScrollPortRef = computed(() => props().onScrollPortRef);
    const elements = computed(() => {
      const scroll = this.scroll()?.nativeElement;
      const article = this.article()?.nativeElement;
      return scroll && article ? { scroll, article } : null;
    });
    effect((onCleanup) => {
      const current = elements();
      const register = onScrollPortRef();
      if (!current) {
        return;
      }
      const releases = [register?.(current.scroll), register?.(current.article)];
      onCleanup(() => releases.forEach((release) => release?.()));
    });
    effect((onCleanup) => {
      const current = elements();
      if (current) {
        const observer = observeFileScroll(current.scroll, current.article, mobile());
        onCleanup(() => observer.destroy());
      }
    });
  }

  protected openImage(item: ImageLightboxItem): void {
    openResolvedImage(this.context.props().onOpenImage ?? undefined, item.src, item.title);
  }
}

/**
 * A text file: as a rendered page, as highlighted or plain source, and in the editor. Source:
 * chat-sidebar-file-view.tsx.
 */
@Component({
  selector: "section[appSidebarFile]",
  imports: [
    Button,
    ChatSidebarEditorMenu,
    DesktopFileChrome,
    DetailElementDirective,
    FileActionButton,
    FileAppCatalog,
    FileDownloadButton,
    FileMarkdown,
    HtmlPreview,
    HtmlPreviewSourceFallback,
    IconDirective,
    PanelLoadingSkeleton,
    SidebarFileMobileRail,
    SidebarFileMobileTextControls,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-file.html",
  host: {
    class: "sidebar-file-view",
    "[class.sidebar-file-view--wrap]": "presentation.wrap()",
    "[class.sidebar-file-view--desktop]": "!mobile()",
    "[class.sidebar-file-view--mobile]": "mobile()",
    "[class.sidebar-file-view--editing]": "edit.editing()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFile {
  readonly content = input.required<FileSidebarContent>({ alias: "appSidebarFile" });

  private readonly context = inject(DETAIL_PANEL);
  protected readonly panel = this.context.panel;
  protected readonly edit = this.panel.edit;
  protected readonly presentation = this.panel.presentation;
  protected readonly search = this.presentation.search;
  protected readonly mobile = this.context.mobile;
  protected readonly icons = { chevron: iconData.chevronDown };
  protected readonly back = computed(() => this.context.props().fileBack);
  protected readonly showingFolder = computed(
    () => !this.mobile() && this.context.props().fileWorkspace?.showingFolder === true,
  );
  protected readonly mobileMenu = computed(() =>
    mobileFileMenu(this.panel, this.context.props().onRevealInWorkspace),
  );
  protected readonly copyContents = computed(() => copyAction(this.panel, "contents"));
  protected readonly copyFailed = computed(() =>
    Object.values(this.panel.copy.feedback()).includes("failed"),
  );
  protected readonly counter = computed(() => {
    const { matches, currentIndex } = this.search;
    return `${matches().length ? currentIndex() + 1 : 0}/${matches().length}`;
  });
  protected readonly showsPreview = computed(
    () => this.presentation.readingMode() === "preview" || this.panel.htmlPreview.showing(),
  );
  /** A file whose rendered page needs no editor shows its text below the error of the editor. */
  protected readonly sourceError = computed(() => {
    const error = this.panel.htmlPreview.file() ? this.edit.error() : null;
    return error && { error, stale: isStaleChunkImportError(error) };
  });
  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly clearCompositionEnd = clearCompositionEnd;
}
