import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  type TemplateRef,
  untracked,
} from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { readMessageWorkContext } from "@openclaw-src/chat/work-context.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ChatMessageRenderPreparation } from "@ui/lib/chat/message-display.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { assistantMessageIsInterrupted } from "@ui/pages/chat/chat-assistant-reply.ts";
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { prepareGroupedMessage } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import {
  observeChatMediaResourceSubscriber,
  releaseChatMediaResourceOwner,
  schedulePairingQrExpiryRefresh,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { OmittedMedia, PairingQrNotices } from "../../media/attachments/attachment-status-card";
import type { OpenSidebar } from "../../media/attachments/message-attachment-model";
import { MessageImages } from "../../media/attachments/message-images";
import { ChatRowDisplayDirective } from "../../media/attachments/row-display";
import { ChatBubbleActivity } from "../../tools/cards/bubble-activity";
import { AssistantViews, BubbleToolCards } from "../../tools/cards/bubble-tool-cards";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { InlineToolCards } from "../../tools/cards/inline-tool-cards";
import { ToolMessage } from "../../tools/cards/tool-message";
import { ChatClawHubCard } from "../../tools/rich-cards/clawhub/clawhub-card";
import { ChatTemplatePluginCards } from "../../tools/rich-cards/clawhub/template-plugin-card";
import { MessageReasoning } from "../notices/message-reasoning";
import { ForwardedDescriptionDisclosure } from "./description-disclosure";
import { MessageElement } from "./message-element";
import { MessageFiles } from "./message-files";
import { MessageInlineViews } from "./message-inline-views";
import { useMessageStyles } from "./message-styles";
import { MessageText } from "./message-text";
import { MessageWorkContext } from "./message-work-context";
import { ReplyLineView } from "./reply-line";
import { submittedAppContext, SubmittedAppContext } from "./submitted-app-context";
import { ChatVideoPreview } from "./video-preview";
import { WorkspaceConflictTranscriptMessage } from "./workspace-conflict-message";

registerEnglishCatalog(registerChatToolLabelsEnglish);
registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatMessageMetadataEnglish);

const createdAutomations = lazyComponent(() =>
  import("../../tools/rich-cards/created-automations").then(
    (module) => module.ChatCreatedAutomations,
  ),
);
const recordingNotice = lazyComponent(() =>
  import("../../media/players/recording-api-key-notice").then(
    (module) => module.RecordingApiKeyNotice,
  ),
);

/**
 * One message: its bubble with text, pictures, files, reasoning, tool results and reactions. It
 * shows nothing for a message without any content that a person can see.
 *
 * Port of GroupedMessage in ui/src/pages/chat/components/chat-message-bubble-view.tsx.
 */
@Component({
  selector: "app-grouped-message",
  imports: [
    AssistantViews,
    BubbleToolCards,
    ChatBubbleActivity,
    ChatClawHubCard,
    ChatImportBoundary,
    ChatRowDisplayDirective,
    ChatTemplatePluginCards,
    ChatVideoPreview,
    ForwardedDescriptionDisclosure,
    InlineToolCards,
    MessageElement,
    MessageFiles,
    MessageImages,
    MessageInlineViews,
    MessageReasoning,
    MessageText,
    MessageWorkContext,
    NgTemplateOutlet,
    OmittedMedia,
    PairingQrNotices,
    ReplyLineView,
    SubmittedAppContext,
    ToolMessage,
    TranslatePipe,
    WorkspaceConflictTranscriptMessage,
  ],
  templateUrl: "./grouped-message.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupedMessage {
  readonly preparation = input.required<ChatMessageRenderPreparation>();
  readonly messageKey = input.required<string>();
  readonly options = input.required<GroupedMessageOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  /** Stands at the end of the bubble. */
  readonly reactions = input<TemplateRef<unknown>>();
  /** Stands beside the text of a person, also when pictures are above the text. */
  readonly avatar = input<TemplateRef<unknown>>();

  protected readonly createdAutomations = createdAutomations;
  protected readonly recordingNotice = recordingNotice;

  /** A pairing code in the message runs out. */
  private readonly mediaRevision = signal(0);
  protected readonly state = computed(() => {
    this.mediaRevision();
    return prepareGroupedMessage(
      this.preparation(),
      this.messageKey(),
      this.options(),
      this.onOpenSidebar(),
    );
  });
  private readonly pairingExpiry = computed(() => this.state().nextPairingQrExpiresAt);
  private readonly mediaOwner = computed(() => this.options().mediaOwner);

  protected readonly display = computed(() =>
    this.options().displayFacts?.forRow(persistedMessageEntryId(this.preparation().message)),
  );
  protected readonly replyLine = computed(() => {
    const line = this.options().replyLine;
    return line && line.state !== "hidden" ? line : undefined;
  });
  protected readonly onToggleDescription = computed(() => {
    const { onToggleToolMessageExpanded: toggle, forwardedDescription } = this.options();
    return (
      toggle &&
      forwardedDescription &&
      ((wasExpanded: boolean) => toggle(forwardedDescription.disclosureId, wasExpanded))
    );
  });
  protected readonly descriptionExpanded = computed(() => {
    const { isToolMessageExpanded, forwardedDescription } = this.options();
    return forwardedDescription && isToolMessageExpanded?.(forwardedDescription.disclosureId);
  });
  protected readonly interrupted = computed(
    () =>
      this.state().sourceRole === "assistant" &&
      assistantMessageIsInterrupted(this.state().message),
  );
  protected readonly hasWorkContext = computed(() =>
    Boolean(readMessageWorkContext(this.state().message)),
  );

  protected readonly images = computed(() =>
    this.state().renderInOrder ? this.state().supplementalImages : this.state().images,
  );
  protected readonly files = computed(() =>
    this.state().renderInOrder
      ? this.state().supplementalAttachments
      : this.state().cardAttachments,
  );
  protected readonly hasText = computed(() =>
    Boolean(this.state().bodyMarkdown || this.state().asyncQuestions || this.state().jsonResult),
  );
  protected readonly hasAppContext = computed(() =>
    Boolean(submittedAppContext(this.state().message)),
  );
  private readonly metadata = computed(() =>
    asNullableRecord(asNullableRecord(this.state().message)?.["__openclaw"]),
  );
  /** The provider that needs an API key to write down what the person said. */
  protected readonly audioKeyProvider = computed(() => {
    const provider = this.metadata()?.["audioApiKeyRequired"];
    return this.state().normalizedRole === "user" && typeof provider === "string"
      ? provider
      : undefined;
  });
  protected readonly catalogTruncated = computed(
    () => !this.state().hasToolCards && this.metadata()?.["catalogTruncated"] === true,
  );

  constructor() {
    useMessageStyles();
    effect((onCleanup) => {
      const owner = this.mediaOwner();
      const key = this.messageKey();
      const expiresAt = this.pairingExpiry();
      if (expiresAt === undefined) {
        return;
      }
      const refresh = () => this.mediaRevision.update((revision) => revision + 1);
      untracked(() => {
        observeChatMediaResourceSubscriber(owner, refresh);
        schedulePairingQrExpiryRefresh(key, expiresAt, refresh);
      });
      onCleanup(() => releaseChatMediaResourceOwner(refresh));
    });
  }
}
