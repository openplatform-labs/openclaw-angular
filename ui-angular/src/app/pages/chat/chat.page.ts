import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { provideBackgroundPanels } from "../../chat/details/agents-processes/registration";
import { providePaneContextPanel } from "../../chat/model-controls/context/chat-context-panel";
import { provideSessionDiscussionPanel } from "../../chat/side-panel/diff/registration";
import { provideSessionFilesPanel } from "../../chat/side-panel/files/registration";
import { detailFileViewer, provideDetailPanel } from "../../chat/side-panel/viewers/registration";
import { provideChatBrowserPanel } from "../../docks/browser/pane-browser";
import { provideChatDesktopPanel } from "../../docks/desktop/pane-desktop";
import { provideChatLinkReaderPanel } from "../../docks/link-reader/pane-link-reader";
import { provideChatTerminalPanel } from "../../docks/terminal/pane-terminal";
import { provideChatBoardPanel } from "../../shared/board/chat/pane-board";
import { providePluginPanels } from "../../shared/plugin-host/chat/registration";
import { SessionDialogs } from "../../shared/session-actions/views/session-dialogs";
import { LoadingSkeleton } from "../../shared/ui/loading-state";
import { ChatRouteState, ChatSessionPage } from "./page-view";
import { ChatDialogs } from "./page-view/chat-dialogs";
import { ChatSnapshotCache } from "./platform";
import { createChatRouteResolver, createChatRouteView } from "./route-page";

/** Chat and Dashboard: the open sessions, or why the address opens none. */
@Component({
  selector: "app-chat-page",
  imports: [ChatRouteState, ChatSessionPage, LoadingSkeleton],
  template: `
    @let view = route.view();
    @if (view.kind === "session") {
      <openclaw-chat-page [data]="view.data" />
    } @else if (view.kind !== "loading") {
      @if (route.bootDraft()) {
        <!-- It takes the text field that was there before the app. -->
        <app-loading-skeleton composer data-chat [header]="false">
          <app-chat-route-state embedded [view]="view" />
          <p>{{ route.bootDraftHint() }}</p>
        </app-loading-skeleton>
      } @else {
        <app-chat-route-state [view]="view" />
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }

    p {
      margin: 0;
      color: var(--muted);
    }
  `,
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
      import("./pane-view/chat-pane.component").then((module) => module.ChatPaneComponent),
    ),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPage {
  readonly routeId = input.required<string>();

  protected readonly route = createChatRouteView(createChatRouteResolver());

  constructor() {
    inject(SessionDialogs);
    inject(ChatDialogs);
  }
}
