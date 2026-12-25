import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  viewChildren,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { FileDownloadButton } from "../../media/previews";
import { useSessionPanelRailStyles } from "../files/side-file-styles";
import { DETAIL_PANEL } from "./detail-context";
import { DesktopFileNavigation } from "./desktop-file-navigation";
import { FileActionButton } from "./file-action-button";
import { FileActionMenu } from "./file-action-menu";
import { fileActionIcon } from "./file-action-view";
import { FileAppCatalog } from "./file-app-catalog";

/**
 * The bar of a text file on the desktop: where it is, how it is read, and what can be done with it.
 * Source: DesktopFileChrome in chat-sidebar-file-chrome.tsx.
 */
@Component({
  selector: "div[appDesktopFileChrome]",
  imports: [
    Button,
    DesktopFileNavigation,
    FileActionButton,
    FileActionMenu,
    FileAppCatalog,
    FileDownloadButton,
    TranslatePipe,
  ],
  templateUrl: "./desktop-file-chrome.html",
  host: {
    class: "sidebar-file-view__path-bar session-panel-rail",
    "data-presentation": "desktop",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopFileChrome {
  readonly content = input.required<FileSidebarContent>();

  private readonly context = inject(DETAIL_PANEL);
  private readonly menus = viewChildren(FileActionMenu);
  protected readonly toolbar = this.context.toolbar;
  protected readonly download = this.context.panel.download;
  protected readonly editing = this.context.panel.edit.editing;
  protected readonly workspace = computed(() => this.context.props().fileWorkspace);
  /** The chosen way to read a file that has a preview. */
  protected readonly mode = computed(() => {
    const chosen = this.toolbar.readingModes().find((mode) => mode.checked);
    return chosen
      ? {
          icon: fileActionIcon(chosen),
          label: `${t("chat.detailPanel.readingMode")}: ${chosen.label}`,
        }
      : null;
  });

  constructor() {
    useSessionPanelRailStyles();
    const { searchToggle } = this.context.elements;
    // Which of the two menus is on screen depends on the width of the panel.
    const visibleMenu = () =>
      this.menus()
        .map((menu) => menu.trigger()?.nativeElement)
        .findLast((trigger) => trigger?.checkVisibility({ checkVisibilityCSS: true }));
    searchToggle.set(visibleMenu);
    inject(DestroyRef).onDestroy(() =>
      searchToggle.update((current) => (current === visibleMenu ? undefined : current)),
    );
  }
}
