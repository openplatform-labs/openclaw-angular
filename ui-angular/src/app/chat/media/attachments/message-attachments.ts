import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  isCrossOriginHttpSource,
  safeAttachmentHref,
} from "@ui/pages/chat/components/chat-attachment-href.ts";
import { openResolvedImage } from "@ui/pages/chat/components/chat-image-presentation.ts";
import { shouldDeferAttachmentCard } from "@ui/pages/chat/components/chat-message-attachment-admission-model.ts";
import { resolveAttachmentSource } from "@ui/pages/chat/components/chat-message-attachment-source.ts";
import { isLocalAssistantAttachmentSource } from "@ui/pages/chat/components/chat-message-local-media.ts";
import type {
  AssistantAttachmentItem,
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { isSentPastedTextAttachment } from "@ui/pages/chat/components/chat-pasted-text.ts";
import { isSentCommentAttachment } from "@ui/pages/chat/components/chat-sent-comments.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ChatAudioPlayer, ChatVideoPlayer } from "../players";
import { ChatSvgAttachment } from "../previews";
import {
  attachmentAdmissionScope,
  attachmentScope,
  createChatAttachmentAdmission,
} from "./attachment-admission";
import { AssistantAttachmentStatusCard } from "./attachment-status-card";
import { CompactAttachmentCard } from "./compact-attachment-card";
import { createMediaModel } from "./media-model";
import {
  attachmentErrorReason,
  attachmentFileSearch,
  attachmentTitle,
  createVideoTiles,
  pastedTextAddress,
  prepareAttachment,
  quickTimeSize,
  type AttachmentPresentation,
  type OpenSidebar,
} from "./message-attachment-model";
import { MessageVideoPreview } from "./message-video-preview";
import { ChatPastedText } from "./pasted-text";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

/** A file of a message that could be sent. */
@Component({
  selector: "app-message-attachment-content",
  imports: [
    AssistantAttachmentStatusCard,
    ChatAudioPlayer,
    ChatPastedText,
    ChatSvgAttachment,
    ChatVideoPlayer,
    CompactAttachmentCard,
    MessageVideoPreview,
    TranslatePipe,
  ],
  templateUrl: "./message-attachment-content.html",
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MessageAttachmentContent {
  readonly item = input.required<AttachmentItem>();
  readonly options = input.required<ImageRenderOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  readonly presentation = input<AttachmentPresentation>();
  readonly gallery = input<boolean>();
  readonly onPlay = input<() => void>();
  readonly assistantAttachmentLoaded = output();

  private readonly deferred = computed(() =>
    shouldDeferAttachmentCard(this.item(), this.presentation() ?? "inline"),
  );
  private readonly scope = computed(() =>
    attachmentAdmissionScope([this.item().attachment], this.options()),
  );
  private readonly viewport = createChatAttachmentAdmission(this.scope, () => !this.deferred());
  protected readonly admission = computed(() =>
    this.deferred() ? this.viewport.admission() : undefined,
  );
  protected readonly model = createMediaModel(this.options, this.scope, (options) =>
    prepareAttachment({
      item: this.item(),
      options,
      onOpenSidebar: this.onOpenSidebar(),
      presentation: this.presentation(),
      admission: this.admission(),
    }),
  );
  protected readonly attachment = computed(() => this.model().attachment);
  /** Its address is known, or it never had to be asked for. */
  private readonly ready = computed(() => !this.admission() || Boolean(this.model().media));

  private readonly videoTiles = createVideoTiles();
  protected readonly tile = computed(() =>
    this.videoTiles.project({
      model: this.model(),
      options: this.options(),
      presentation: this.presentation(),
      gallery: this.gallery(),
      ready: this.ready(),
    }),
  );
  protected readonly posterChanged = (loaded: boolean) => this.videoTiles.posterChanged(loaded);
  protected readonly quickTimeSize = computed(() => quickTimeSize(this.model()));

  protected readonly kind = computed(() => {
    const tile = this.tile();
    if (tile) {
      return tile.key ? "video-tile" : "video-loading";
    }
    const { attachment, imageAttachment, pastedText, resolved, safeAttachmentUrl } = this.model();
    if (
      !pastedText &&
      (resolved?.status === "unavailable" || (resolved?.status === "checking" && !this.admission()))
    ) {
      return "status";
    }
    if (pastedText) {
      return "pasted-text";
    }
    if (this.ready()) {
      if (imageAttachment) {
        return "svg";
      }
      if (attachment.kind === "audio" || attachment.kind === "video") {
        if (!safeAttachmentUrl) {
          return "no-preview";
        }
        if ((this.presentation() ?? "inline") === "inline") {
          return attachment.kind;
        }
      }
    }
    return "card";
  });

  protected readonly title = computed(() => attachmentTitle(this.model()));
  protected readonly path = computed(() => {
    const { url } = this.attachment();
    return isLocalAssistantAttachmentSource(url) ? url : undefined;
  });
  protected readonly pastedTextSource = computed(() => pastedTextAddress(this.model()));
  protected readonly pastedTextScope = computed(() =>
    attachmentScope(this.options(), this.attachment().url),
  );
  protected readonly svgDownload = computed(() => safeAttachmentHref(this.model().attachmentUrl));
  protected readonly openSvg = (src: string, release: () => void) => {
    const { onOpenImage, onRequestOpenImage } = this.options();
    openResolvedImage(onOpenImage, src, this.title(), release, onRequestOpenImage?.());
  };
  protected openVideo(): void {
    (this.onPlay() ?? this.model().openAttachmentSidebar)?.();
  }
}

/**
 * One file of a message: its player, its picture, a row that opens it beside the chat, or why it is
 * not there. `presentation` is "inline" by default.
 *
 * With `[onPlay]` a video plays in its place; the caller then changes `presentation` to "inline".
 *
 * Port of MessageAttachment in ui/src/pages/chat/components/chat-message-attachments-solid.tsx.
 */
@Component({
  selector: "app-message-attachment",
  imports: [AssistantAttachmentStatusCard, MessageAttachmentContent, TranslatePipe],
  template: `
    @if (sent(); as item) {
      <app-message-attachment-content
        [item]="item"
        [options]="options()"
        [onOpenSidebar]="onOpenSidebar()"
        [presentation]="presentation()"
        [gallery]="gallery()"
        [onPlay]="onPlay()"
        (assistantAttachmentLoaded)="assistantAttachmentLoaded.emit()"
      />
    } @else {
      <app-assistant-attachment-status-card
        [label]="item().attachment.label"
        [mimeType]="item().attachment.mimeType"
        [badge]="'chat.attachments.notSent' | t"
        [reason]="failure()"
        [onFindWorkspaceFile]="findFile()"
      />
    }
  `,
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageAttachment {
  readonly item = input.required<AssistantAttachmentItem>();
  readonly options = input.required<ImageRenderOptions>();
  /** Without it files have no "Open". */
  readonly onOpenSidebar = input<OpenSidebar>();
  readonly presentation = input<AttachmentPresentation>();
  /** One of several tiles. */
  readonly gallery = input<boolean>();
  readonly onPlay = input<() => void>();
  /** A player or picture has its final size. */
  readonly assistantAttachmentLoaded = output();

  protected readonly sent = computed(() => {
    const item = this.item();
    return item.type === "attachment" ? item : null;
  });
  protected readonly failure = computed(() => attachmentErrorReason(this.item()));
  protected readonly findFile = computed(() => attachmentFileSearch(this.item(), this.options()));
}

/** Where to read a comment that was sent with a message. */
export type SentCommentSource = {
  readonly identity: string;
  readonly src?: string;
  readonly sizeBytes?: number;
  readonly pending?: boolean;
};

/** What the view of sent comments gets. It draws `fallback` for each file that is no comment. */
export type SentCommentsContext = {
  readonly $implicit: {
    readonly comments: readonly AttachmentItem[];
    /** The whole message is a comment. */
    readonly inline: boolean;
    readonly options: ImageRenderOptions;
    resolve(item: AttachmentItem): SentCommentSource;
    readonly fallback: TemplateRef<{ readonly $implicit: AttachmentItem }>;
  };
};

/**
 * The files of a message below its text.
 *
 *     <app-assistant-attachments [attachments]="files()" [options]="options()" [onOpenSidebar]="open" />
 *
 * Without any file it shows nothing, but an `@if` around it keeps the spacing of the bubble.
 *
 * Port of AssistantAttachments in ui/src/pages/chat/components/chat-message-attachments-solid.tsx.
 */
@Component({
  selector: "app-assistant-attachments",
  imports: [MessageAttachment, NgTemplateOutlet],
  template: `
    @if (commentsContext(); as context) {
      <ng-container
        [ngTemplateOutlet]="sentComments() ?? eachComment"
        [ngTemplateOutletContext]="context"
      />
    }
    @for (item of files(); track $index) {
      <app-message-attachment
        [item]="item"
        [options]="options()"
        [onOpenSidebar]="onOpenSidebar()"
        [presentation]="presentationOf(item)"
        (assistantAttachmentLoaded)="assistantAttachmentLoaded.emit()"
      />
    }

    <ng-template #eachComment>
      @for (item of comments(); track $index) {
        <ng-container
          [ngTemplateOutlet]="fallback"
          [ngTemplateOutletContext]="{ $implicit: item }"
        />
      }
    </ng-template>
    <ng-template #fallback let-item>
      <app-message-attachment
        [item]="item"
        [options]="options()"
        [onOpenSidebar]="onOpenSidebar()"
        presentation="card"
        (assistantAttachmentLoaded)="assistantAttachmentLoaded.emit()"
      />
    </ng-template>
  `,
  host: {
    "[class.chat-assistant-attachments]": "attachments().length > 0",
    "[class.chat-assistant-attachments--preview-chips]": "chips()",
    "[hidden]": "attachments().length === 0",
  },
  styleUrl: "./styles/message-attachments.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantAttachments {
  readonly attachments = input.required<readonly AssistantAttachmentItem[]>();
  readonly options = input.required<ImageRenderOptions>();
  readonly onOpenSidebar = input<OpenSidebar>();
  /** Off in the messages of a person, where files are rows. */
  readonly inlinePlayback = input<boolean>();
  readonly inlineComments = input<boolean>();
  readonly assistantAttachmentLoaded = output();
  /** Draws the comments of a message as one chip or as text. Without it each comment is a file. */
  readonly sentComments = input<TemplateRef<SentCommentsContext>>();

  protected readonly comments = computed(() =>
    this.inlinePlayback() === false ? this.attachments().filter(isSentCommentAttachment) : [],
  );
  protected readonly files = computed(() =>
    this.attachments().filter(
      (item) => this.inlinePlayback() !== false || !isSentCommentAttachment(item),
    ),
  );
  protected readonly chips = computed(
    () =>
      this.inlinePlayback() === false &&
      (this.comments().length > 0 || this.files().some(isSentPastedTextAttachment)),
  );
  protected readonly presentationOf = (item: AssistantAttachmentItem): AttachmentPresentation =>
    this.inlinePlayback() !== false ||
    (item.type === "attachment" && item.attachment.kind === "audio")
      ? "inline"
      : "card";

  private readonly fallback =
    viewChild.required<TemplateRef<{ $implicit: AttachmentItem }>>("fallback");
  private readonly commentSources = createMediaModel(
    this.options,
    () => attachmentScope(this.options()),
    (options) => new Map(this.comments().map((item) => [item, commentSource(item, options)])),
  );
  protected readonly commentsContext = computed((): SentCommentsContext | null => {
    const comments = this.comments();
    return comments.length === 0
      ? null
      : {
          $implicit: {
            comments,
            inline: Boolean(this.inlineComments()) && this.files().length === 0,
            options: this.options(),
            resolve: (item) => this.commentSources().get(item) ?? { identity: item.attachment.url },
            fallback: this.fallback(),
          },
        };
  });
}

function commentSource(item: AttachmentItem, options: ImageRenderOptions): SentCommentSource {
  const { url: identity } = item.attachment;
  const resolved = resolveAttachmentSource(item.attachment, options);
  if (resolved.status !== "available") {
    return { identity, pending: resolved.status === "checking" };
  }
  const { src, sizeBytes } = resolved.source;
  const readable =
    /^data:text\/plain;base64,[a-z0-9+/]*={0,2}$/i.test(src) ||
    (safeAttachmentHref(src) && !isCrossOriginHttpSource(src));
  return { identity, src: readable ? src : undefined, sizeBytes };
}
