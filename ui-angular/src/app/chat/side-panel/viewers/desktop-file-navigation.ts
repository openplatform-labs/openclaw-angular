import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { FileReaderWorkspace } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { WorkspaceBreadcrumb } from "../files/workspace-breadcrumb-view";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

/** Where the file is: the way through the folders, or its path when there is no workspace. */
@Component({
  selector: "app-desktop-file-navigation",
  imports: [IconDirective, TextOverflowDirective, Tooltip, TranslatePipe, WorkspaceBreadcrumb],
  template: `
    @if (workspace(); as workspace) {
      <div class="session-panel-rail__group">
        <button
          type="button"
          class="session-panel-rail__button sidebar-file-view__action"
          [attr.aria-label]="'chat.detailPanel.toggleTree' | t"
          [attr.aria-pressed]="treeVisible()"
          [appTooltip]="'chat.detailPanel.toggleTree' | t"
          (click)="toggleTree($event)"
        >
          <svg [appIcon]="icons.tree"></svg>
        </button>
        @if (!treeVisible()) {
          <button
            type="button"
            class="session-panel-rail__button sidebar-file-view__action"
            [attr.aria-label]="'chat.workspaceFiles.search' | t"
            [appTooltip]="'chat.workspaceFiles.search' | t"
            (click)="search($event)"
          >
            <svg [appIcon]="icons.search"></svg>
          </button>
        }
      </div>
      <app-workspace-breadcrumb
        [path]="workspace.path"
        [rootLabel]="workspace.rootLabel"
        [sourceLabel]="workspace.sourceLabel"
        [name]="name()"
        (browsePath)="workspace.onBrowsePath($event)"
      />
    } @else {
      <span class="sidebar-file-view__path" appTextOverflow [title]="path()">{{
        path() || name()
      }}</span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopFileNavigation {
  readonly name = input.required<string>();
  readonly path = input.required<string>();
  readonly workspace = input<FileReaderWorkspace | null>();

  protected readonly icons = { tree: iconData.panelLeft, search: iconData.search };
  protected readonly treeVisible = computed(
    () => this.workspace()?.catalog.navigation?.treeVisible === true,
  );

  protected toggleTree(event: MouseEvent): void {
    this.setMotion(event);
    this.workspace()?.catalog.onTreeVisibleChange?.(!this.treeVisible());
  }

  protected search(event: MouseEvent): void {
    this.setMotion(event);
    this.workspace()?.catalog.onSearchOpenChange?.(true);
  }

  /** A key press moves the tree at once, a click with movement. */
  private setMotion({ currentTarget, detail }: MouseEvent): void {
    const reader =
      currentTarget instanceof HTMLElement
        ? currentTarget.closest<HTMLElement>(".chat-files-panel__content")
        : null;
    if (reader) {
      reader.dataset["treeMotion"] = detail === 0 ? "instant" : "animated";
    }
  }
}
