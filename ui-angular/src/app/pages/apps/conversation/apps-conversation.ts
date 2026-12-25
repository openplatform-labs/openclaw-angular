import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import { registerAppsEnglish } from "@ui/i18n/locales/en-apps.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { provideBackgroundPanels } from "../../../chat/details/agents-processes/registration";
import { providePaneContextPanel } from "../../../chat/model-controls/context/chat-context-panel";
import { provideSessionDiscussionPanel } from "../../../chat/side-panel/diff/registration";
import { provideSessionFilesPanel } from "../../../chat/side-panel/files/registration";
import {
  detailFileViewer,
  provideDetailPanel,
} from "../../../chat/side-panel/viewers/registration";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { provideChatBrowserPanel } from "../../../docks/browser/pane-browser";
import { provideChatDesktopPanel } from "../../../docks/desktop/pane-desktop";
import { provideChatLinkReaderPanel } from "../../../docks/link-reader/pane-link-reader";
import { provideChatTerminalPanel } from "../../../docks/terminal/pane-terminal";
import { provideChatBoardPanel } from "../../../shared/board/chat/pane-board";
import { McpAppDiscoveryStatus } from "../../../shared/mcp-app";
import { providePluginPanels } from "../../../shared/plugin-host/chat/registration";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import { reportShellLayout } from "../../../shell/frame/page-layout";
import { ChatDialogs } from "../../chat/page-view/chat-dialogs";
import { ChatPaneComponent } from "../../chat/pane-view";
import { ChatSnapshotCache } from "../../chat/platform";

registerEnglishCatalog(registerAppsEnglish);
registerEnglishCatalog(registerMcpAppEnglish);

/**
 * The conversation of a session with an MCP app open beside it. Without the app of the link it says
 * what is missing. It has the code of the whole chat: load it on demand.
 *
 * Port of ui/src/pages/apps/apps-conversation.tsx.
 */
@Component({
  selector: "app-apps-conversation",
  imports: [ChatPaneComponent, McpAppDiscoveryStatus, TranslatePipe],
  template: `
    @if (launch(); as launch) {
      @for (pane of [{ key: paneKey() }]; track pane.key) {
        <openclaw-chat-pane
          class="mcp-app-conversation"
          paneId="plugin-app"
          [active]="true"
          [sessionKey]="launch.sessionKey"
          [agentId]="launch.agentId"
          [presentationId]="'plugin-app:' + launch.sessionKey"
          [mcpAppLaunch]="launch"
        />
      }
    } @else {
      <div class="mcp-app-workspace__notice">
        <app-mcp-app-discovery-status
          emptyRole="alert"
          [request]="request()"
          [emptyMessage]="(missingApp() ? 'appsPage.missingApp' : 'mcpApp.invalidLink') | t"
        />
      </div>
    }
  `,
  styleUrl: "./apps-conversation.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  // What the panels of a chat need, as in ChatPage.
  providers: [
    ChatSnapshotCache,
    provideDetailPanel(),
    provideSessionFilesPanel(detailFileViewer),
    provideSessionDiscussionPanel(),
    providePaneContextPanel(),
    provideChatTerminalPanel(),
    provideChatBrowserPanel(),
    provideChatBoardPanel(),
    provideChatDesktopPanel(),
    provideChatLinkReaderPanel(),
    providePluginPanels(),
    provideBackgroundPanels(() =>
      import("../../chat/pane-view/chat-pane.component").then((module) => module.ChatPaneComponent),
    ),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppsConversation {
  readonly launch = input<McpAppOpenDetail>();
  /** The gateway knows no app of that server or plugin, so signing in can help. */
  readonly missingApp = input(false);
  readonly connectionRevision = input.required<number>();
  readonly request = input.required<{ readonly promise: Promise<void> } | undefined>();

  private readonly pane = viewChild(ChatPaneComponent);
  private readonly replaced = signal(0);
  /** Another session and another connection get a pane of their own. Another link does not. */
  protected readonly paneKey = computed(() =>
    JSON.stringify([this.launch()?.sessionKey, this.connectionRevision(), this.replaced()]),
  );

  constructor() {
    inject(SessionDialogs);
    inject(ChatDialogs);
    reportShellLayout(() => ({ pluginEmbed: true }));
    effect(() => {
      if (this.pane()?.outdated()) {
        untracked(() => this.replaced.update((count) => count + 1));
      }
    });
  }
}
