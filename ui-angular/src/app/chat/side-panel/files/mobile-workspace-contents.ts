import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import type { IconData } from "../../../shared/ui/icons";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { useWorkspaceMobileStyles } from "./side-file-styles";
import { WorkspaceTranscriptAttachments } from "./transcript-attachment-row";
import { createMobileWorkspaceCatalog, type MobileWorkspaceRow } from "./workspace-mobile-catalog";

const ROW_ICONS: Readonly<Record<MobileWorkspaceRow["kind"], IconData>> = {
  folder: iconData.folder,
  image: iconData.image,
  code: iconData.fileCode,
  file: iconData.fileText,
  attachment: iconData.paperclip,
};

/** The files of a session in the phone layout. Source: chat-session-workspace-mobile-adapter.tsx. */
@Component({
  selector: "app-mobile-workspace-contents",
  imports: [
    Button,
    IconDirective,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TextOverflowDirective,
    TranslatePipe,
    WorkspaceTranscriptAttachments,
  ],
  templateUrl: "./mobile-workspace-contents.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileWorkspaceContents {
  readonly workspace = input.required<
    SessionWorkspaceProps & { onScrollPortRef?: (element: HTMLElement) => void | (() => void) }
  >();
  /** False while something covers the list. */
  readonly presented = input(true);

  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>("scroll");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly searchField = viewChild.required<ElementRef<HTMLInputElement>>("searchField");
  private readonly breadcrumbs = viewChild<ElementRef<HTMLElement>>("breadcrumbs");

  protected readonly icons = {
    back: iconData.chevronLeft,
    next: iconData.chevronRight,
    open: iconData.chevronDown,
    search: iconData.search,
    folder: iconData.folder,
  };
  protected readonly rowIcons = ROW_ICONS;
  protected readonly catalog = createMobileWorkspaceCatalog(
    this.workspace,
    {
      scroll: () => this.scroll().nativeElement,
      content: () => this.content().nativeElement,
      searchField: () => this.searchField().nativeElement,
      breadcrumbs: () => this.breadcrumbs()?.nativeElement,
    },
    { presented: this.presented },
  );

  constructor() {
    useWorkspaceMobileStyles();
    // The sheet around the list reads its scroll container once.
    afterRenderEffect((onCleanup) => {
      const element = this.scroll().nativeElement;
      const release = untracked(() => this.workspace().onScrollPortRef?.(element));
      if (release) {
        onCleanup(release);
      }
    });
  }
}
