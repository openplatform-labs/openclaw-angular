import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  type Signal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { BindPluginActions, PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { visibleChatActivityPills } from "@ui/pages/chat/components/chat-activity-pills-visibility.ts";
import {
  type ChatDetailsElements,
  registerChatDetailsElement,
} from "@ui/pages/chat/components/chat-details-geometry.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { createPaneComposerEditor } from "../../../chat/composer/editor/pane-composer-editor";
import { ChatComposer } from "../../../chat/composer/shell/composer/chat-composer";
import { createChatComposer } from "../../../chat/composer/shell/composer/chat-composer-state";
import { ChatActivityPills } from "../../../chat/details/environment/chat-activity-pills";
import { CompactAttachmentCard, MessageImages } from "../../../chat/media/attachments";
import { ChatCommentController } from "../../../chat/messages/comments";
import { ChatNotice } from "../../../chat/messages/notices";
import { ChatInlineApproval, createComposerQuestions } from "../../../chat/questions-approvals";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { ChatConversationHistoryError } from "../../../chat/transcript/view/chat-conversation-history-error";
import { ChatScrollToLatest } from "../../../chat/transcript/view/chat-scroll-to-latest";
import { ChatThread } from "../../../chat/transcript/view/chat-thread";
import { TranscriptSearch } from "../../../chat/transcript/view/chat-transcript-search";
import { storeSignal } from "../../../core/state/store-signal";
import { createTranscriptLinkPreviews } from "../../../docks/link-reader/registration";
import {
  type SkillFileOpening,
  SkillFileHovercard,
} from "../../../shared/cards/skill-file-hovercard";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import type { McpAppCatalogStore } from "../../../shared/mcp-app/catalog/create-mcp-app-catalog";
import { McpAppContextStrip } from "../../../shared/mcp-app/context/mcp-app-context-strip";
import { mcpAppCatalog } from "../../../shared/mcp-app/lazy-views";
import { ComposerPluginActions } from "../../../shared/plugin-host/chat/composer-plugin-actions";
import { PluginContributions } from "../../../shared/plugin-host/contributions/plugin-contributions";
import { PluginSurface } from "../../../shared/plugin-host/view/plugin-surface";
import { Button } from "../../../shared/ui/button";
import { createMemberWelcomeSlot, MemberWelcomeStep } from "../../new-session/member-welcome";
import { CHAT_PANE } from "../pane-view/chat-pane.token";
import { createTemplateSetupComposer } from "../route-page/template-setup";
import { PaneOutboxRecovery } from "../send-engine/chat-outbox-recovery-view";
import { createChatView, SAVED_INPUTS_HEIGHT } from "../view";
import { ChatComposerCompanion } from "./chat-composer-companion";
import { ChatComposerNotices } from "./chat-composer-notices";
import { ChatConversationNotices } from "./chat-conversation-notices";
import { ChatFooterNotices } from "./chat-footer-notices";
import { ChatTopbarNotices } from "./chat-topbar-notices";

registerEnglishCatalog(registerChatSessionEnglish);

const usageLimit = lazyComponent(() =>
  import("./chatgpt-usage-limit").then((module) => module.ChatGPTUsageLimit),
);
const setupComposer = lazyComponent(() =>
  import("../../new-session/view/creation-composer").then((module) => module.CreationComposer),
);
let conversations = 0;

/**
 * The conversation of a pane: its messages, what stands above and beside them, and the composer.
 * Port of ui/src/pages/chat/chat-view.tsx.
 */
@Component({
  selector: "app-chat-view",
  imports: [
    Button,
    ChatActivityPills,
    ChatCommentController,
    ChatComposer,
    ChatComposerCompanion,
    ChatComposerNotices,
    ChatConversationHistoryError,
    ChatConversationNotices,
    ChatFooterNotices,
    ChatImportBoundary,
    ChatInlineApproval,
    ChatNotice,
    ChatScrollToLatest,
    ChatThread,
    ChatTopbarNotices,
    CompactAttachmentCard,
    ComposerPluginActions,
    McpAppContextStrip,
    MemberWelcomeStep,
    MessageImages,
    PaneOutboxRecovery,
    PluginContributions,
    PluginSurface,
    SkillFileHovercard,
    TranscriptSearch,
  ],
  templateUrl: "./conversation-view.html",
  styleUrls: ["./styles/conversation.css", "./styles/history.css"],
  // The page of a session that is still being created has the same frame.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationView {
  /** The details find their place beside the conversation with these. */
  readonly detailsElements = input<ChatDetailsElements>();

  protected readonly pane = inject(CHAT_PANE);
  private readonly questions = createComposerQuestions({
    props: this.pane.chatProps,
    composer: this.pane.core.composer,
  });
  protected readonly view = createChatView({
    props: this.pane.chatProps,
    asyncQuestions: () => {
      const presentation = this.questions.presentation();
      if (!presentation) {
        throw new Error("The questions of a conversation are read without a conversation.");
      }
      return presentation;
    },
    composer: this.pane.core.composer.element,
  });
  protected readonly welcome = createMemberWelcomeSlot(this.pane.core.context);
  protected readonly composer = createChatComposer({
    editor: createPaneComposerEditor(this.pane),
    props: this.view.composerProps,
    question: this.questions.panel,
    memberWelcome: this.welcome.active,
  });
  protected readonly setup = createTemplateSetupComposer({
    sessionKey: computed(() => this.view.props().sessionKey),
    ownsComposer: computed(() => this.view.props().ownsComposer !== false),
  });

  private readonly readPluginActions = signal<(() => readonly PluginActionItem[]) | undefined>(
    undefined,
  );
  /** On a phone the actions of plugins stand in the plus menu. */
  protected readonly pluginMenu = computed(() => this.readPluginActions()?.());
  protected readonly bindPluginMenu: BindPluginActions = (read) => {
    this.readPluginActions.set(() => read());
    return () => this.readPluginActions.set(undefined);
  };

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly appsAdvertised = storeSignal(
    this.pane.core.context.gateway,
    () =>
      isGatewayMethodAdvertised(this.pane.core.context.gateway.snapshot, "mcp.app.discover") ===
      true,
    { equal: Object.is },
  );
  /** Stays true, so that a lost connection does not take an open catalog away. */
  protected readonly appsOffered = linkedSignal<boolean, boolean>({
    source: this.appsAdvertised,
    computation: (advertised, previous) => advertised || previous?.value === true,
  });
  /** The apps whose resources the plus menu offers. */
  protected readonly resourceCatalog = signal<McpAppCatalogStore | undefined>(undefined);
  /** On the page of the apps the conversation stands beside its app, and offers no resources. */
  private readonly bindResourceCatalog = (catalog: McpAppCatalogStore) => {
    if (!this.element.closest(".mcp-app-workspace")) {
      this.resourceCatalog.set(catalog);
    }
    return () => this.resourceCatalog.set(undefined);
  };
  protected readonly appCatalogView = mcpAppCatalog;
  protected readonly appCatalogInputs = computed(() => {
    const { sessionKey, currentAgentId } = this.view.props();
    return {
      surface: "thread",
      sessionKey,
      agentId: currentAgentId,
      open: this.composer.menuOpen(),
      bindResourceCatalog: this.bindResourceCatalog,
    };
  });

  protected readonly composerTargetId = `chat-footer-${++conversations}`;
  protected readonly savedInputsHeight = SAVED_INPUTS_HEIGHT;
  protected readonly usageLimitView = usageLimit;
  protected readonly setupComposerView = setupComposer;
  protected readonly usageLimitInputs = computed(() => ({
    limit: this.view.usageLimit,
    open: this.view.usageLimitOpen(),
  }));

  protected readonly skillFileScope = computed(() => {
    const { gatewayClient, currentAgentId, sessionKey } = this.view.props();
    return { client: gatewayClient, agentId: currentAgentId ?? undefined, sessionKey };
  });
  protected readonly focusComposer = computed(
    () => this.view.frame.transcriptProps().onFocusComposer,
  );
  protected readonly visiblePin = computed(() => {
    const { paneId } = this.view.props();
    return (id: string) => getTranscriptState(paneId).commentPins?.visiblePin(id);
  });
  protected readonly activityPills = computed(() => {
    const pills = this.view.footer.activities();
    return pills && visibleChatActivityPills(pills)
      ? { ...pills, onLayout: this.view.props().onActivityPillsLayout }
      : undefined;
  });

  private readonly frame = viewChild.required<ElementRef<HTMLElement>>("frame");
  private readonly footer = viewChild.required<ElementRef<HTMLElement>>("footer");
  private readonly inlineRetry = viewChild<string, ElementRef<HTMLButtonElement>>("inlineRetry", {
    read: ElementRef,
  });

  private readonly thread = signal<HTMLDivElement | null>(null);
  protected readonly bindThread = (element: HTMLDivElement) => {
    const release = this.view.elements.transcript.bind(element);
    this.thread.set(element);
    return () => {
      release();
      this.thread.set(null);
    };
  };

  constructor() {
    this.loadLinkPreviews();
    const { elements } = this.view;
    this.register(this.frame, elements.frame.bind, "frame");
    this.register(this.footer, elements.footer.bind, "footer");
    this.register(this.inlineRetry, elements.retry.bind);
  }

  protected retryHistory(): void {
    const button = this.inlineRetry()?.nativeElement;
    if (button) {
      this.view.history.retry(button);
    }
  }

  protected openSkillFile({ file, line }: SkillFileOpening): void {
    this.view.props().onOpenSidebar?.({
      kind: "file",
      ...file,
      name: "SKILL.md",
      language: "markdown",
      line,
    });
  }

  /** Loads the previews of the links on the screen before the reader points at one. */
  private loadLinkPreviews(): void {
    const previews = computed(() => (this.thread() ? createTranscriptLinkPreviews() : undefined));
    effect((onCleanup) => {
      const loader = previews();
      onCleanup(() => loader?.disconnect());
    });
    effect(() => {
      const loader = previews();
      const thread = this.thread();
      const { sessionKey, gatewayClient } = this.view.props();
      const presented = this.view.presented();
      const connected = Boolean(gatewayClient?.connected);
      if (loader && thread) {
        untracked(() => loader.update(thread, sessionKey, presented, connected));
      }
    });
  }

  private register<E extends HTMLElement>(
    child: Signal<ElementRef<E> | undefined>,
    bind: (element: E) => () => void,
    part?: "frame" | "footer",
  ): void {
    effect((onCleanup) => {
      const element = child()?.nativeElement;
      const details = part && this.detailsElements();
      if (element) {
        onCleanup(untracked(() => bind(element)));
        if (part && details) {
          onCleanup(untracked(() => registerChatDetailsElement(details, part, element)));
        }
      }
    });
  }
}
