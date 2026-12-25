import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { DETAIL_PANEL } from "./detail-context";
import { MCP_APP_VIEWS } from "./mcp-app-views";

/** The MCP apps that can open a file. */
@Component({
  selector: "app-file-app-catalog",
  imports: [ChatImportBoundary],
  template: `
    @if (apps && content().path) {
      <app-chat-import-boundary inline [source]="apps.catalog" [inputs]="inputs()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileAppCatalog {
  readonly content = input.required<FileSidebarContent>();

  private readonly context = inject(DETAIL_PANEL);
  protected readonly apps = inject(MCP_APP_VIEWS, { optional: true });
  protected readonly inputs = computed(() => {
    const { sessionKey, agentId } = this.context.props().attachmentRuntime;
    const { draftContext, path } = this.content();
    return {
      surface: "file",
      sessionKey: sessionKey ?? draftContext?.sessionKey ?? "",
      agentId: agentId ?? "",
      filePath: path,
    };
  });
}
