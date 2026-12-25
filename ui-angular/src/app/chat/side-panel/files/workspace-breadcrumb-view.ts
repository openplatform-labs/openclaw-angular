import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
  viewChildren,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import type { MenuItem } from "../../../shared/floating/menu-types";
import { useWorkspaceStyles } from "./side-file-styles";
import { createWorkspaceBreadcrumb } from "./workspace-breadcrumb";

/**
 * The path of a file or folder in one line. Folders that do not fit go into a menu, and the name is
 * cut in the middle:
 *
 *     <app-workspace-breadcrumb [path]="path" [rootLabel]="root" (browsePath)="open($event)" />
 */
@Component({
  selector: "app-workspace-breadcrumb",
  imports: [IconDirective, Menu, MenuTrigger],
  template: `
    <nav #container class="workspace-breadcrumb" [attr.aria-label]="view.labels().path">
      @if (sourceLabel()) {
        <span #source class="workspace-breadcrumb__source">
          {{ sourceLabel() }}
          <svg [appIcon]="icons.next"></svg>
        </span>
      }
      @for (folder of view.folders(); track folder.path; let index = $index) {
        @if (index === view.menuIndex()) {
          <span class="workspace-breadcrumb__overflow">
            <button
              type="button"
              class="workspace-breadcrumb__menu"
              [title]="view.labels().hiddenFolders"
              [attr.aria-label]="view.labels().hiddenFolders"
              [appMenuTrigger]="menu"
            >
              <svg [appIcon]="icons.more"></svg>
              <svg [appIcon]="icons.next"></svg>
            </button>
            <app-menu
              #menu
              [label]="view.labels().hiddenFolders"
              [items]="hiddenFolders()"
              (itemSelect)="browsePath.emit($event.detail.id.slice(prefix.length))"
            />
          </span>
        }
        <span
          #folderElement
          class="workspace-breadcrumb__part"
          [class.is-overflowed]="folder.hidden"
          [attr.data-path]="folder.path"
          [attr.aria-hidden]="folder.hidden"
        >
          <button
            type="button"
            [attr.tabindex]="folder.hidden ? -1 : null"
            (click)="browsePath.emit(folder.path)"
          >
            {{ folder.label }}
          </button>
          <svg [appIcon]="icons.next"></svg>
        </span>
      }
      <span #measure aria-hidden="true" class="workspace-breadcrumb__measure">{{
        view.name()
      }}</span>
      <span
        #current
        class="workspace-breadcrumb__current"
        role="img"
        aria-current="page"
        [title]="view.title()"
        [attr.aria-label]="view.name()"
        >{{ view.shownName() }}</span
      >
    </nav>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceBreadcrumb {
  readonly path = input.required<string>();
  readonly rootLabel = input.required<string>();
  /** Stands in place of the folders, for a file that is not in the workspace. */
  readonly sourceLabel = input<string>();
  /** The shown name, when it is not the last part of the path. */
  readonly name = input<string>();
  readonly browsePath = output<string>();

  private readonly container = viewChild.required<ElementRef<HTMLElement>>("container");
  private readonly source = viewChild<ElementRef<HTMLElement>>("source");
  private readonly measure = viewChild.required<ElementRef<HTMLElement>>("measure");
  private readonly current = viewChild.required<ElementRef<HTMLElement>>("current");
  private readonly folderElements = viewChildren<ElementRef<HTMLElement>>("folderElement");

  protected readonly icons = {
    next: iconData.chevronRight,
    more: iconData.moreHorizontal,
    folder: iconData.folder,
  };
  protected readonly prefix = "folder:";
  protected readonly view = createWorkspaceBreadcrumb(
    () => ({
      path: this.path(),
      rootLabel: this.rootLabel(),
      sourceLabel: this.sourceLabel(),
      name: this.name(),
    }),
    {
      container: () => this.container().nativeElement,
      source: () => this.source()?.nativeElement,
      name: () => this.measure().nativeElement,
      current: () => this.current().nativeElement,
      folder: (path) =>
        this.folderElements().find(({ nativeElement }) => nativeElement.dataset["path"] === path)
          ?.nativeElement,
    },
  );
  protected readonly hiddenFolders = computed((): MenuItem[] =>
    this.view.hiddenFolders().map(({ path, label }) => ({
      id: `${this.prefix}${path}`,
      label,
      icon: this.icons.folder,
    })),
  );

  constructor() {
    useWorkspaceStyles();
  }
}
