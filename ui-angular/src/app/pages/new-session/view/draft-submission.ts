import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { parseMarkdownJson } from "@ui/components/markdown-json.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { resolveMessageDisplayMarkdown } from "@ui/lib/chat/message-display.ts";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { participantPalette } from "@ui/lib/reactive/participant-palette.ts";
import { hasUserFileAttachments } from "@ui/pages/chat/components/chat-message-attachments.ts";
import { projectMessageMedia } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import type { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { MessageImages } from "../../../chat/media/attachments";
import { AssistantAttachments } from "../../../chat/media/attachments/message-attachments";
import { ChatAuthorAvatar, ChatAvatar, MessageMarkdown } from "../../../chat/messages/bubble";
import { useMessageStyles } from "../../../chat/messages/bubble/message-styles";
import { ChatWorkingIndicator } from "../../../chat/messages/notices";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { DraftCompletion } from "../submission/draft-page-view";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type PendingMessage = NonNullable<NewSessionPageOwner["submission"]["pendingMessage"]>;

const MESSAGE_KEY = "new-session-submission";
const TEXT_OPTIONS = { role: "user", isStreaming: false };
const MARKDOWN_OPTIONS = { codeBlockChrome: "none", codeBlockInteraction: "wrap" } as const;

/**
 * The first message as the chat will show it, and below it how the creation goes on. Port of
 * ui/src/pages/new-session/draft-submission-view.tsx.
 */
@Component({
  selector: "app-new-session-submission",
  imports: [
    AssistantAttachments,
    Button,
    ChatAuthorAvatar,
    ChatAvatar,
    ChatWorkingIndicator,
    InlineAlert,
    MessageImages,
    MessageMarkdown,
    TranslatePipe,
  ],
  templateUrl: "./draft-submission.html",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__starting chat-thread-inner" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionSubmission {
  readonly message = input.required<PendingMessage>();
  readonly avatarPlacement = input<"footer" | "gutter">("gutter");
  readonly openImage = input.required<(item: ImageLightboxItem) => void>();
  readonly statusLabel = input<string>();
  readonly completion = input<DraftCompletion>();

  protected readonly messageKey = MESSAGE_KEY;
  protected readonly textOptions = TEXT_OPTIONS;
  protected readonly markdownOptions = MARKDOWN_OPTIONS;
  protected readonly palette = computed(() => participantPalette.read()?.style(null));
  private readonly normalized = computed(() => normalizeMessage(this.message()));
  protected readonly sender = computed(() => this.normalized().sender);
  protected readonly media = computed(() =>
    projectMessageMedia(this.message(), this.normalized().content),
  );
  protected readonly hasFiles = computed(() => hasUserFileAttachments(this.media().attachments));
  protected readonly markdown = computed(() =>
    resolveMessageDisplayMarkdown(this.message(), this.normalized()),
  );
  protected readonly json = computed(() => parseMarkdownJson(this.markdown()));
  protected readonly imageOptions = computed(() => ({ onOpenImage: this.openImage() }));
  protected readonly indicator = computed(() => ({
    kind: "reading-indicator" as const,
    key: MESSAGE_KEY,
    startedAt: this.message().timestamp,
  }));
  protected readonly indicatorOptions = computed(() => ({
    startupLabel: this.statusLabel() ?? t("newSession.starting"),
  }));

  constructor() {
    useMessageStyles();
  }
}
