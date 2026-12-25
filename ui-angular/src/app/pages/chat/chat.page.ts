import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { SessionDialogs } from "../../shared/session-actions/views/session-dialogs";
import { LoadingSkeleton } from "../../shared/ui/loading-state";
import { provideChatPanePanels } from "./chat-pane-panels";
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
  providers: [ChatSnapshotCache, provideChatPanePanels()],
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
