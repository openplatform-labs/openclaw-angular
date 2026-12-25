import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import type { MenuEntry } from "../../../shared/floating/menu-types";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import type { IconData } from "../../../shared/ui/icons";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { FileDisclosure } from "./file-disclosure";
import { RailRow } from "./rail-row";
import { useWorkspaceStyles } from "./side-file-styles";
import {
  TranscriptAttachmentRow,
  WorkspaceTranscriptAttachments,
} from "./transcript-attachment-row";
import { WorkspaceBreadcrumb } from "./workspace-breadcrumb-view";
import { createWorkspaceCatalog } from "./workspace-catalog";
import type { WorkspaceChoice } from "./workspace-choices";
import { FILTER_ICONS } from "./workspace-icons";
import { WorkspaceRows } from "./workspace-rows";

const menuItems = (
  choices: readonly WorkspaceChoice[],
  icons: Readonly<Partial<Record<string, IconData>>> = {},
): MenuEntry[] =>
  choices.map(({ id, label, checked, choose }) => ({
    id,
    label,
    checked,
    type: "radio",
    icon: icons[id],
    onSelect: choose,
  }));

/**
 * The files of a session: its own files first, then the tree of the workspace. Without a
 * presentation it is the plain list with buttons on each file. Source:
 * chat-session-workspace-desktop.tsx.
 */
@Component({
  selector: "app-desktop-workspace-contents",
  imports: [
    Button,
    FileDisclosure,
    IconDirective,
    Menu,
    MenuTrigger,
    NgTemplateOutlet,
    PanelLoadingSkeleton,
    RailRow,
    TextOverflowDirective,
    TranscriptAttachmentRow,
    TranslatePipe,
    WorkspaceBreadcrumb,
    WorkspaceRows,
    WorkspaceTranscriptAttachments,
  ],
  templateUrl: "./desktop-workspace-contents.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopWorkspaceContents {
  readonly workspace = input.required<SessionWorkspaceProps>();
  /** False while something covers the list. */
  readonly presented = input(true);

  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>("searchField");
  private readonly searchButton = viewChild<ElementRef<HTMLElement>>("searchButton");
  private readonly treeScroll = viewChild<ElementRef<HTMLElement>>("treeScroll");
  private readonly sessionScroll = viewChild<ElementRef<HTMLElement>>("sessionScroll");

  protected readonly icons = {
    folder: iconData.folder,
    search: iconData.search,
    close: iconData.x,
    open: iconData.chevronDown,
    closed: iconData.chevronRight,
    grid: iconData.layoutGrid,
    list: iconData.list,
  };
  protected readonly catalog = createWorkspaceCatalog(
    this.workspace,
    {
      searchField: () => this.searchField()?.nativeElement,
      searchButton: () => this.searchButton()?.nativeElement,
      tree: () => this.treeScroll()?.nativeElement,
      session: () => this.sessionScroll()?.nativeElement,
    },
    { presented: this.presented },
  );
  protected readonly filterLabel = computed(
    () => this.catalog.filterMenu()?.choices.find((choice) => choice.checked)?.label,
  );
  protected readonly filterItems = computed(() =>
    menuItems(this.catalog.filterMenu()?.choices ?? [], FILTER_ICONS),
  );
  protected readonly displayItems = computed((): MenuEntry[] => {
    const menu = this.catalog.displayMenu();
    return menu
      ? [
          { kind: "heading", id: "view", label: menu.view.label },
          ...menuItems(menu.view.choices, { list: iconData.list, grid: iconData.layoutGrid }),
          { kind: "separator", id: "separator" },
          { kind: "heading", id: "sort", label: menu.sort.label },
          ...menuItems(menu.sort.choices),
        ]
      : [];
  });
  protected readonly hasMatchingAttachments = computed(() => {
    const { attachments, query, results } = this.catalog.search;
    return (
      results() !== null &&
      query().trim() !== "" &&
      (attachments.entries().length > 0 || attachments.notice() !== null)
    );
  });
  /** The tree is on screen, so a folder in it can move. */
  protected readonly treeShown = computed(
    () => this.catalog.treeVisible() && this.catalog.search.results() === null,
  );
  protected readonly projectInstant = signal(true);

  constructor() {
    useWorkspaceStyles();
  }

  protected toggleProject(event: MouseEvent): void {
    this.projectInstant.set(event.detail === 0);
    this.catalog.project()?.toggle();
  }
}
