import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DETAIL_PANEL } from "./detail-context";
import { FileActionMenu } from "./file-action-menu";
import { editorActions } from "./file-actions";

registerEnglishCatalog(registerFilePreviewEnglish);

/**
 * Opens the file in an editor of this computer. Shown only when the Gateway runs here. Source:
 * chat-sidebar-editor-menu.tsx.
 */
@Component({
  selector: "app-chat-sidebar-editor-menu",
  imports: [FileActionMenu, TranslatePipe],
  template: `
    <app-file-action-menu
      placement="bottom-end"
      triggerClass="sidebar-file-mobile__button"
      [label]="'chat.detailPanel.openInEditor' | t"
      [icon]="icon"
      [actions]="actions()"
      [open]="presentation.editorMenuOpen()"
      (openChange)="presentation.setEditorMenuOpen($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSidebarEditorMenu {
  private readonly panel = inject(DETAIL_PANEL).panel;
  protected readonly presentation = this.panel.presentation;
  protected readonly icon = iconData.externalLink;
  protected readonly actions = computed(() => editorActions(this.panel));
}
