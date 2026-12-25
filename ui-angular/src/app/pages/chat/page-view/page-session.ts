import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  Injector,
  input,
  type OnInit,
  runInInjectionContext,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { ChatPaneComponent } from "../pane-view/chat-pane.component";
import { type ChatPagePane, type ChatPaneSession, createChatPaneSession } from "../route-page";
import { PendingSessionCreate } from "./pending-session-create";

/**
 * A session that a split pane shows or keeps: its pane, or what is known of it while it is created.
 * Port of ChatPageSession in ui/src/pages/chat/chat-page-pane-render.tsx.
 */
@Component({
  selector: "app-chat-page-session",
  imports: [ChatPaneComponent, PendingSessionCreate],
  template: `
    @let pane = session.inputs();
    @if (session.pending()) {
      <openclaw-pending-session-create
        class="chat-pane-cache__pane"
        [class]="session.classes()"
        [attr.aria-hidden]="session.presented() ? 'false' : 'true'"
        [attr.inert]="session.presented() ? null : ''"
        [sessionKey]="pane.sessionKey"
        [viewport]="pane.viewport"
      />
    } @else {
      @for (mount of [mounts()]; track mount) {
        <openclaw-chat-pane
          class="chat-pane-cache__pane"
          [class]="session.classes()"
          [attr.data-mcp-app-owner-key]="session.mcpAppOwnerKey()"
          [attr.aria-hidden]="session.presented() ? 'false' : 'true'"
          [attr.inert]="session.presented() ? null : ''"
          [paneId]="pane.paneId"
          [presentationId]="pane.presentationId"
          [paneLabel]="pane.paneLabel"
          [sessionKey]="pane.sessionKey"
          [agentId]="pane.agentId"
          [catalogProfileRelation]="pane.catalogProfileRelation"
          [inputRegion]="pane.inputRegion"
          [compact]="pane.compact"
          [viewport]="pane.viewport"
          [onboarding]="pane.onboarding"
          [active]="pane.active"
          [presented]="pane.presented"
          [visuallyPresented]="pane.visuallyPresented"
          [routeLoadingSkeleton]="pane.routeLoadingSkeleton"
          [routeResolutionPending]="pane.routeResolutionPending"
          [routeFace]="pane.routeFace"
          [routeMessageId]="pane.routeMessageId"
          [dashboardExpanded]="pane.dashboardExpanded"
          [draft]="pane.draft"
          [focusComposer]="pane.focusComposer"
          [ownsRouteComposer]="pane.ownsRouteComposer"
          [chatMessagesBySession]="pane.chatMessagesBySession"
          [sessionSnapshotStore]="pane.sessionSnapshotStore"
          [onFaceChange]="pane.onFaceChange"
          [onFocusPane]="pane.onFocusPane"
          [onPaneSessionChange]="pane.onPaneSessionChange"
          [onSessionDeleted]="pane.onSessionDeleted"
          [onSplitDown]="pane.onSplitDown"
          [onSplitRight]="pane.onSplitRight"
          [onClosePane]="pane.onClosePane"
        />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPageSession implements OnInit {
  readonly options = input.required<ChatPagePane>();
  /** Another session needs another element. */
  readonly sessionKey = input.required<string>();

  protected session!: ChatPaneSession;
  protected readonly mounts = signal(0);
  private readonly pane = viewChild(ChatPaneComponent);
  private readonly injector = inject(Injector);

  constructor() {
    effect(() => {
      if (this.pane()?.outdated()) {
        untracked(() => this.mounts.update((count) => count + 1));
      }
    });
  }

  ngOnInit(): void {
    this.session = runInInjectionContext(this.injector, () =>
      createChatPaneSession(this.options, this.sessionKey),
    );
  }
}
