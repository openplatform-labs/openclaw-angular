import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { formatChatWorkContext } from "@openclaw-src/chat/work-context.ts";
import type { HomeSelectionTarget } from "@ui/app/assistant-dock.ts";
import { chatInputOwnerForContext } from "@ui/app/chat-input-owner.ts";
import { registerAssistantContextEnglish } from "@ui/i18n/locales/en-assistant-context.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatWorkContext } from "@ui/pages/chat/chat-work-context.ts";
import type { ChatPaneHostElement } from "../../../chat/contracts/chat-pane";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { provideChatPanePanels } from "../../../pages/chat/chat-pane-panels";
import { ChatDialogs } from "../../../pages/chat/page-view/chat-dialogs";
import { ChatPaneComponent } from "../../../pages/chat/pane-view/chat-pane.component";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { LoadingState } from "../../../shared/ui/loading-state";
import { createHomeAvailability } from "./home-availability";
import { HomeSessionUnavailable } from "./home-session-unavailable";
import { PluginSelectionButton } from "./plugin-selection-button";

registerEnglishCatalog(registerAssistantContextEnglish);

/** How much of a selection a message takes along. */
const SELECTION_LIMIT = 640;

/**
 * One conversation in the assistant panel: Home, or a session that a plugin opened. With a session
 * go the place in the application that the person is looking at and what they selected there.
 * Port of ui/src/components/home-session-solid.tsx.
 */
@Component({
  selector: "openclaw-home-session",
  imports: [
    Button,
    ChatPaneComponent,
    HomeSessionUnavailable,
    IconButton,
    IconDirective,
    LazyViewError,
    LoadingState,
    PluginSelectionButton,
    TranslatePipe,
  ],
  providers: [provideChatPanePanels()],
  templateUrl: "./home-session.html",
  styleUrl: "../styles/home-session.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSession {
  readonly sessionKey = input.required<string>();
  readonly agentId = input.required<string>();
  readonly homeDock = input(false);
  readonly workContext = input<ChatWorkContext>();
  readonly workContextAttachment = input<ChatWorkContext & { focusComposer?: boolean }>();
  readonly onClose = input<() => void>();

  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly removeIcon = iconFor("x");
  protected readonly viewport = { narrow: true };
  private readonly application = inject(APPLICATION_CONTEXT);
  private readonly pane = viewChild<unknown, ElementRef<ChatPaneHostElement>>("pane", {
    read: ElementRef,
  });
  protected readonly availability = createHomeAvailability(this);

  private readonly work = computed((): ChatWorkContext => this.workContext() ?? { page: "chat" });
  protected readonly includeContext = linkedSignal({
    source: this.homeDock,
    computation: () => true,
  });
  /** Another conversation or another place on the page has nothing selected yet. */
  protected readonly selection = linkedSignal({
    source: computed(() => {
      const { page, detail, sessionKey, sessionId, agentId, file } = this.work();
      return JSON.stringify([
        this.application.gateway.connection.gatewayUrl,
        this.homeDock(),
        this.sessionKey(),
        this.agentId(),
        page,
        detail,
        sessionKey,
        sessionId,
        agentId,
        file,
      ]);
    }),
    computation: () => "",
  });
  protected readonly context = computed((): ChatWorkContext => ({
    ...this.work(),
    selection: this.selection() || undefined,
  }));
  protected readonly contextText = computed(() => formatChatWorkContext(this.context()));
  protected readonly sentContext = computed(() =>
    this.includeContext() &&
    (this.selection() || (!this.homeDock() && !this.workContextAttachment()))
      ? this.context()
      : undefined,
  );
  private readonly shownPane = viewChild(ChatPaneComponent);
  private readonly mounts = signal(0);
  /** A pane keeps its conversation, so another one gets a new pane. */
  protected readonly paneMount = computed(() => {
    const { gatewayUrl } = this.application.gateway.connection;
    const identity = `home-dock:${JSON.stringify([gatewayUrl, this.agentId(), this.sessionKey()])}`;
    return { identity, key: `${this.mounts()}:${identity}` };
  });

  constructor() {
    inject(SessionDialogs);
    inject(ChatDialogs);
    effect(() => {
      if (this.shownPane()?.outdated()) {
        untracked(() => this.mounts.update((count) => count + 1));
      }
    });
    const acceptsSelections = computed(
      () => this.homeDock() && this.availability.state().status === "available",
    );
    effect((onCleanup) => {
      if (acceptsSelections()) {
        onCleanup(
          untracked(() =>
            this.application.assistantDock.attachHomeSelectionTarget(this.selectionTarget),
          ),
        );
      }
    });
  }

  protected attachSelection(text: string): void {
    if (text.trim()) {
      this.selection.set(truncateUtf16Safe(text, SELECTION_LIMIT));
      this.includeContext.set(true);
    }
  }

  /** Text that is commented on in the chat of the page goes into the message box here. */
  private readonly selectionTarget: HomeSelectionTarget = (source) => {
    const pane = untracked(this.pane)?.nativeElement;
    const writable = () => pane?.composerElement?.disabled === false;
    if (!pane || !writable() || (source && this.host.contains(source))) {
      return undefined;
    }
    return (annotation) => {
      if (!writable() || !pane.stageSelectionComment(annotation)) {
        return false;
      }
      chatInputOwnerForContext(this.application).claim("dock");
      pane.focusComposerInput();
      return true;
    };
  };
}
