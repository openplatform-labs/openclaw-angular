import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  untracked,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { composerInputFocusElement } from "@ui/lib/composer-input.ts";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import {
  type ChatDetailsElements,
  registerChatDetailsElement,
} from "@ui/pages/chat/components/chat-details-geometry.ts";
import { isSidebarSlotVisible } from "@ui/pages/chat/sidebar-layout.ts";
import { ChatComposerCapabilityDialogsView } from "../../../chat/composer-menus/menus/views/chat-composer-capability-dialogs";
import { SubagentReaderHeader } from "../../../chat/details/agents-processes";
import { ChatMachine } from "../../../chat/details/environment";
import {
  type ChatDetailsGoalBinding,
  ChatMobilePeopleGrid,
  ChatPaneMobilePeople,
  PaneDetails,
} from "../../../chat/details/shell";
import { PaneHeader } from "../../../chat/header/menu/pane-header";
import { PaneSidebarRegion } from "../../../chat/side-panel/region";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { ImageLightbox } from "../../../shared/lightbox/image-lightbox";
import { PluginContributions } from "../../../shared/plugin-host/contributions/plugin-contributions";
import { SessionBackground } from "../../../shared/session-view/background/session-background";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { ChatProviderReviewDialog } from "../conversation/chat-provider-review";
import { ChatTopbarNotices } from "../conversation/chat-topbar-notices";
import { ConversationView } from "../conversation/conversation-view";
import { errorNotice } from "../view/notice-content";
import { ChatBoardResetConfirmation } from "./board-reset-confirmation";
import { CHAT_PANE } from "./chat-pane.token";

/**
 * What a pane shows once it exists: header, conversation, side panels, and the dialogs of the
 * session. Port of ui/src/pages/chat/chat-pane-layout-view.tsx.
 */
@Component({
  selector: "app-chat-pane-content",
  imports: [
    ChatBoardResetConfirmation,
    ChatComposerCapabilityDialogsView,
    ChatMachine,
    ChatMobilePeopleGrid,
    ChatPaneMobilePeople,
    ChatProviderReviewDialog,
    ChatTopbarNotices,
    ConversationView,
    ImageLightbox,
    LazyViewError,
    ModalDialog,
    NgTemplateOutlet,
    PaneDetails,
    PaneHeader,
    PaneSidebarRegion,
    PluginContributions,
    SessionBackground,
    SubagentReaderHeader,
    TranslatePipe,
  ],
  templateUrl: "./chat-pane-content.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneContent {
  protected readonly pane = inject(CHAT_PANE);
  protected readonly core = this.pane.core;
  protected readonly panels = this.pane.panels;

  /** The parts of the pane whose place the details look at. Each view adds its own. */
  protected readonly elements: ChatDetailsElements = {
    getComposerInput: () => {
      const { textarea } = this.core.composer.element;
      return textarea ? composerInputFocusElement(textarea) : null;
    },
    focusComposer: () => void this.pane.handle.focusComposerInput(),
  };
  protected readonly registerPane = (element: HTMLElement) =>
    registerChatDetailsElement(this.elements, "pane", element);
  protected readonly registerHeader = (element: HTMLElement) =>
    registerChatDetailsElement(this.elements, "header", element);

  protected readonly reader = computed(() => this.core.inputs.subagentReader());
  protected readonly showsHeader = computed(() => !this.reader() && !this.core.inputs.compact());
  protected readonly externalPanelsToggle = computed(
    () => this.panels.sessionPresentation() === "desktop" && this.showsHeader(),
  );
  protected readonly desktopReader = computed(() =>
    this.panels.sessionPresentation() === "desktop"
      ? { sessionKey: this.core.host.sessionKey }
      : undefined,
  );

  private readonly conversationVisible = computed(() =>
    isSidebarSlotVisible(this.panels.layout(), "conversation"),
  );
  /** The conversation stays once it was on screen, because its transcript is expensive to build. */
  protected readonly conversationMounted = linkedSignal<boolean, boolean>({
    source: () => this.core.presented() && this.conversationVisible(),
    computation: (shown, previous) => shown || previous?.value === true,
  });
  protected readonly backgroundPresented = computed(
    () => this.core.presented() && this.core.visuallyPresented() && this.conversationVisible(),
  );

  /** The connection that the header was last shown for. A hidden pane may still show that header. */
  private readonly shownGeneration = linkedSignal<
    { presented: boolean; generation: number },
    number
  >({
    source: () => ({
      presented: this.core.presented(),
      generation: this.core.connectionGeneration(),
    }),
    computation: ({ presented, generation }, previous) =>
      presented || !previous ? generation : previous.value,
  });
  protected readonly headerPresentation: PresentationBinding = {
    owner: this.core.element,
    isPresented: () => untracked(this.core.visuallyPresented),
    preview: () =>
      untracked(
        () => !this.core.presented() && this.core.connectionGeneration() === this.shownGeneration(),
      ),
  };

  /** The conversation shows its error itself, unless another panel covers it. */
  protected readonly headerNotices = computed(() => {
    if (this.conversationVisible() || !this.showsHeader()) {
      return undefined;
    }
    const { host } = this.core;
    const paused = Boolean(this.core.transcriptSession().selectedSession?.providerReview);
    const error = paused ? host.pausedError : host.lastError;
    return error
      ? {
          error: errorNotice({
            error,
            detail: host.lastErrorDetail,
            onDismiss: this.pane.chatProps().onDismissError,
          }),
        }
      : undefined;
  });

  protected readonly agentId = computed(() => this.pane.chatProps().currentAgentId ?? undefined);

  protected readonly goal = computed((): ChatDetailsGoalBinding => {
    const chat = this.pane.chatProps();
    const { host } = this.core;
    return {
      connected: chat.connected,
      resumeBusy: chat.goalResumeBusy,
      canAct:
        chat.connected &&
        chat.canSend &&
        !chat.submitDisabledReason &&
        Boolean(chat.currentSessionId) &&
        !chat.goalPending,
      sessionId: chat.currentSessionId ?? undefined,
      pending: chat.goalPending,
      onGoalAction: chat.onGoalAction,
      onGoalSubmit: chat.onGoalSubmit,
      getGoalSubmitError: () => host.chatError,
    };
  });

  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected reloadPage(): void {
    void retryStaleChunkReloadWhenReachable({ canReload: () => !this.destroyed });
  }
}
