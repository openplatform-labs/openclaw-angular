import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ChatToolOutput } from "../../tools/cards/tool-output-view";
import { ChatDetailPanel } from "./chat-detail-panel";
import { createDetailSlot, detailCloseSlot } from "./detail-slot";

registerEnglishCatalog(registerFilePreviewEnglish);

/**
 * The detail of a chat: a tool result, a file, an image, a diff, or why there is none. Load it with
 * `provideDetailPanel()` or `detailFileViewer`; it brings all viewers.
 *
 * Port of ui/src/pages/chat/components/chat-detail-slot-view.tsx.
 */
@Component({
  selector: "app-chat-detail-slot",
  imports: [ChatDetailPanel, ChatToolOutput, InlineAlert, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @let shown = view();
    @switch (shown.kind) {
      @case ("loading") {
        <app-panel-loading-skeleton variant="review" [label]="'common.loading' | t" />
      }
      @case ("unavailable") {
        <app-inline-alert
          class="review-unavailable"
          [tone]="shown.permission ? 'info' : 'danger'"
          [heading]="shown.permission ? '' : ('chat.detailPanel.unavailable' | t)"
          [role]="shown.permission ? 'status' : 'alert'"
          >{{ shown.message }}</app-inline-alert
        >
      }
      @case ("tool-output") {
        <openclaw-chat-tool-output
          class="chat-sidebar"
          [content]="shown.content"
          [loadFullMessage]="props().chat.loadFullAssistantMessage"
          [connectionEpoch]="props().chat.connectionEpoch"
        />
      }
      @case ("panel") {
        @let panel = shown.props;
        <openclaw-chat-detail-panel
          class="chat-sidebar"
          [registerPanelHost]="props().registerPanelHost"
          [content]="panel.content"
          [attachmentChat]="panel.attachmentChat"
          [onScrollPortRef]="panel.onScrollPortRef"
          [panelPresentation]="panel.panelPresentation"
          [panelActive]="panel.panelActive"
          [filePresentation]="panel.filePresentation"
          [filePresented]="panel.filePresented"
          [fileBack]="panel.fileBack"
          [fileWorkspace]="panel.fileWorkspace"
          [onFileInteraction]="panel.onFileInteraction"
          [onFileDraftChange]="panel.onFileDraftChange"
          [fileNavigation]="panel.fileNavigation ?? null"
          [execNode]="panel.execNode ?? null"
          [attachmentRuntime]="panel.attachmentRuntime"
          [basePath]="panel.basePath ?? ''"
          [canvasPluginSurfaceUrl]="panel.canvasPluginSurfaceUrl ?? null"
          [embedSandboxMode]="panel.embedSandboxMode ?? 'scripts'"
          [allowExternalEmbedUrls]="panel.allowExternalEmbedUrls ?? false"
          [embedded]="panel.embedded ?? true"
          [onOpenWorkspaceFile]="panel.onOpenWorkspaceFile ?? null"
          [onBrowseFiles]="panel.onBrowseFiles"
          [onOpenSessionLink]="panel.onOpenSessionLink ?? null"
          [onRevealInWorkspace]="panel.onRevealInWorkspace ?? null"
          [onOpenImage]="panel.onOpenImage ?? null"
          (chat-detail-panel-close)="close()"
        />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .review-unavailable {
      flex: 1;
      align-self: flex-start;
      min-width: 0;
      margin: 16px;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailSlot {
  readonly props = input.required<ChatDetailSlotProps>();

  protected readonly view = createDetailSlot(this.props);

  protected close(): void {
    const { host, content } = this.props();
    host.handleCloseSidebar(detailCloseSlot(content));
  }
}
