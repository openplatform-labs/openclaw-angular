import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { FilePreviewSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { FileDownloadButton } from "../../media/previews";
import { useSessionPanelRailStyles } from "../files/side-file-styles";
import { DETAIL_PANEL } from "./detail-context";
import { DesktopFileNavigation } from "./desktop-file-navigation";
import { FileSessionMenu } from "./file-action-menu";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

/** A file that cannot be shown: its name and a download. */
@Component({
  selector: "section[appSidebarFileFallback]",
  imports: [
    DesktopFileNavigation,
    FileDownloadButton,
    FileSessionMenu,
    PanelEmptyState,
    TranslatePipe,
  ],
  template: `
    <div class="sidebar-file-view__path-bar session-panel-rail" data-presentation="desktop">
      <div class="sidebar-file-view__path-field">
        <app-desktop-file-navigation
          [name]="name()"
          [path]="file().path"
          [workspace]="workspace()"
        />
      </div>
      <div class="session-panel-rail__actions">
        <div class="session-panel-rail__group">
          <app-file-download-button
            buttonClass="session-panel-rail__button sidebar-file-view__action"
            [scopeKey]="scopeKey()"
            [download]="file().download"
          />
          <app-file-session-menu [attachment]="attachment" />
        </div>
      </div>
    </div>
    <div class="sidebar-file-view__workspace-body">
      <app-panel-empty-state
        presentation="desktop"
        [icon]="icon"
        [heading]="'chat.attachments.previewUnavailable' | t"
        [description]="'chat.detailPanel.downloadToView' | t"
      >
        <app-file-download-button
          data-panel-action
          showLabel
          [scopeKey]="scopeKey()"
          [download]="file().download"
        />
      </app-panel-empty-state>
    </div>
  `,
  host: { class: "sidebar-file-view sidebar-file-view--desktop" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFileFallback {
  readonly file = input.required<FilePreviewSource>({ alias: "appSidebarFileFallback" });
  readonly name = input.required<string>();

  private readonly context = inject(DETAIL_PANEL);
  protected readonly attachment = this.context.panel.attachment;
  protected readonly icon = iconData.fileText;
  protected readonly workspace = computed(() => this.context.props().fileWorkspace);
  protected readonly scopeKey = computed(() => this.file().artifactId ?? this.file().path);

  constructor() {
    useSessionPanelRailStyles();
  }
}
