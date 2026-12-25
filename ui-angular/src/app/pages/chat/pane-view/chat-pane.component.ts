import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  type OnInit,
  runInInjectionContext,
  type Signal,
  signal,
  untracked,
} from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { availableLinkPreviewReaders, availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import { registerRouteElement } from "@ui/app/route-elements.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { readChatSessionSnapshot } from "@ui/pages/chat/session-message-cache.ts";
import { CHAT_PANE_TAG, type ChatPaneInputs } from "../../../chat/contracts/chat-pane";
import { QUESTION_RESOURCE_VIEW } from "../../../chat/questions-approvals/questions/views/question-resource-preview";
import { MCP_APP_VIEWS } from "../../../chat/side-panel/viewers/mcp-app-views";
import { provideChatTranscript } from "../../../chat/transcript/view/provide-chat-transcript";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { LinkHovercardProvider } from "../../../docks/link-reader/hovercard/link-hovercard-provider";
import { mcpAppCatalog, mcpAppPanel } from "../../../shared/mcp-app/lazy-views";
import { MCP_APP_VIEW } from "../../../shared/mcp-app/view/mcp-app-view.token";
import {
  pluginNotices,
  providePluginMessageViews,
} from "../../../shared/plugin-host/chat/registration";
import { LoadingState } from "../../../shared/ui/loading-state";
import {
  attachChatPaneElement,
  type ChatPane,
  createChatPane,
  type PaneStateOptions,
  prepareChatPane,
  provideChatPaneParts,
} from "../pane";
import { ChatPaneContent } from "./chat-pane-content";
import { CHAT_PANE } from "./chat-pane.token";

/**
 * One conversation with its header, its panels and its composer. The chat page, the home dock and
 * the panel of subagents show it; all inputs are those of `ChatPaneInputs`.
 *
 * A pane keeps the session that it was created for. The page reads and calls the members that
 * `ChatPaneHostElement` lists on its element. Port of ui/src/pages/chat/chat-pane.tsx and of
 * chat-pane-runtime-view.tsx.
 */
@Component({
  selector: CHAT_PANE_TAG,
  imports: [ChatPaneContent, LinkHovercardProvider, LoadingState],
  template: `
    @if (pane()) {
      <openclaw-link-reader-hovercard-provider
        [attr.data-cached-session]="cachedSession"
        [client]="links().client"
        [readers]="links().readers"
        [claimedReaders]="links().claimedReaders"
        [pagePreviewContext]="context"
        [agentId]="links().agentId"
        [sessionKey]="sessionKey()"
      >
        <app-chat-pane-content />
      </openclaw-link-reader-hovercard-provider>
    } @else {
      <app-loading-state [composer]="ownsRouteComposer()" />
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

    openclaw-link-reader-hovercard-provider {
      --panel-loading-grace: 0s;
    }

    openclaw-link-reader-hovercard-provider[data-cached-session="true"] {
      --panel-loading-grace: 200ms;
    }

    app-chat-pane-content {
      display: contents;
    }
  `,
  providers: [
    provideChatTranscript({ notices: pluginNotices }),
    providePluginMessageViews(),
    { provide: MCP_APP_VIEWS, useValue: { catalog: mcpAppCatalog, panel: mcpAppPanel } },
    { provide: QUESTION_RESOURCE_VIEW, useExisting: MCP_APP_VIEW },
    provideChatPaneParts(() => inject(ChatPaneComponent).mounted()),
    { provide: CHAT_PANE, useFactory: () => inject(ChatPaneComponent).mounted() },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneComponent implements OnInit {
  readonly paneId = input<ChatPaneInputs["paneId"]>("single");
  readonly presentationId = input<ChatPaneInputs["presentationId"]>("single");
  readonly paneLabel = input<ChatPaneInputs["paneLabel"]>();
  readonly sessionKey = input<ChatPaneInputs["sessionKey"]>("");
  readonly agentId = input<ChatPaneInputs["agentId"]>();
  readonly catalogProfileRelation = input<ChatPaneInputs["catalogProfileRelation"]>();
  readonly inputRegion = input<ChatPaneInputs["inputRegion"]>("page");
  readonly compact = input<ChatPaneInputs["compact"]>(false);
  readonly subagentReader = input<ChatPaneInputs["subagentReader"]>();
  readonly viewport = input<ChatPaneInputs["viewport"]>();
  readonly onboarding = input<ChatPaneInputs["onboarding"]>(false);
  readonly active = input<ChatPaneInputs["active"]>(false);
  readonly presented = input<ChatPaneInputs["presented"]>(true);
  readonly visuallyPresented = input<ChatPaneInputs["visuallyPresented"]>(true);
  readonly routeLoadingSkeleton = input<ChatPaneInputs["routeLoadingSkeleton"]>(false);
  readonly routeResolutionPending = input<ChatPaneInputs["routeResolutionPending"]>(false);
  readonly routeFace = input<ChatPaneInputs["routeFace"]>();
  readonly routeMessageId = input<ChatPaneInputs["routeMessageId"]>();
  readonly dashboardExpanded = input<ChatPaneInputs["dashboardExpanded"]>(false);
  readonly draft = input<ChatPaneInputs["draft"]>();
  readonly focusComposer = input<ChatPaneInputs["focusComposer"]>(false);
  readonly ownsRouteComposer = input<ChatPaneInputs["ownsRouteComposer"]>(false);
  readonly workContext = input<ChatPaneInputs["workContext"]>();
  readonly workContextAttachment = model<ChatPaneInputs["workContextAttachment"]>();
  readonly mcpAppLaunch = input<ChatPaneInputs["mcpAppLaunch"]>();
  readonly chatMessagesBySession = input<ChatPaneInputs["chatMessagesBySession"]>();
  readonly sessionSnapshotStore = input<ChatPaneInputs["sessionSnapshotStore"]>();
  readonly boardProvider = input<ChatPaneInputs["boardProvider"]>();
  readonly onFaceChange = input<ChatPaneInputs["onFaceChange"]>();
  readonly onFocusPane = input<ChatPaneInputs["onFocusPane"]>();
  readonly onPaneSessionChange = input<ChatPaneInputs["onPaneSessionChange"]>();
  readonly onSessionDeleted = input<ChatPaneInputs["onSessionDeleted"]>();
  readonly onSplitDown = input<ChatPaneInputs["onSplitDown"]>();
  readonly onSplitRight = input<ChatPaneInputs["onSplitRight"]>();
  readonly onClosePane = input<ChatPaneInputs["onClosePane"]>();

  private readonly current = signal<ChatPane | undefined>(undefined);
  /** Undefined until the stored transcript is read, so that the first picture already has it. */
  readonly pane = this.current.asReadonly();
  /** The route wants another session than this pane has: its owner mounts a new one. */
  readonly outdated = computed(() => this.current()?.outdated() ?? false);
  protected cachedSession = false;
  private readonly gateway = inject(GatewayService).snapshot;
  /** What the previews of links in this pane need. */
  protected readonly links = computed(() => {
    const snapshot = this.gateway();
    return {
      client: snapshot.phase === "connected" ? snapshot.client : null,
      readers: availableLinkPreviewReaders(snapshot),
      claimedReaders: availableLinkReaders(snapshot),
      agentId: this.agentId() ?? parseAgentSessionKey(this.sessionKey())?.agentId,
    };
  });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly context = inject(APPLICATION_CONTEXT);

  constructor() {
    afterNextRender(() => {
      const release = registerRouteElement(this.element);
      if (release) {
        this.destroyRef.onDestroy(release);
      }
    });
  }

  ngOnInit(): void {
    const preparation = prepareChatPane(this.context, untracked(this.sessionKey));
    const create = (inlineCommands?: PaneStateOptions["inlineCommands"]) => {
      if (!this.destroyRef.destroyed) {
        runInInjectionContext(this.injector, () => untracked(() => this.create(inlineCommands)));
      }
    };
    if (preparation) {
      void preparation.then(create);
    } else {
      create();
    }
  }

  /** The pane, for the views below, which exist only after it. */
  mounted(): ChatPane {
    const pane = untracked(this.current);
    if (!pane) {
      throw new Error("The chat pane is read before it is created.");
    }
    return pane;
  }

  private create(inlineCommands: PaneStateOptions["inlineCommands"]): void {
    const pane = createChatPane({
      element: this.element,
      inputs: this,
      active: this.active(),
      presented: this.presented(),
      visuallyPresented: this.visuallyPresented(),
      inlineCommands,
    });
    attachChatPaneElement(this.element, pane, this);
    this.follow(this.active, pane.setActive);
    this.follow(this.presented, pane.setPresented);
    this.follow(this.visuallyPresented, pane.setVisuallyPresented);
    const { host } = pane.core;
    this.cachedSession = Boolean(
      readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey: host.sessionKey }),
    );
    if (this.ownsRouteComposer() && !this.cachedSession) {
      finishBootFrame();
    }
    this.current.set(pane);
  }

  /** The page also writes these on the element, so only a change of the input counts. */
  private follow(source: Signal<boolean>, set: (value: boolean) => void): void {
    const value = linkedSignal(source);
    effect(
      () => {
        const next = value();
        untracked(() => set(next));
      },
      { injector: this.injector },
    );
  }
}
