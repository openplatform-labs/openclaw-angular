import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  signal,
  type TemplateRef,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { readAttachmentText } from "@ui/pages/chat/components/chat-attachment-text-reader.ts";
import {
  parseCommentAttachment,
  type CommentPreview,
} from "@ui/pages/chat/components/chat-comment-preview.ts";
import { needsAttachmentSourceAdmission } from "@ui/pages/chat/components/chat-message-attachment-admission-model.ts";
import {
  isChatMediaResourceCurrent,
  observeChatMediaResource,
  type AttachmentItem,
  type ChatMediaResource,
  type ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import {
  createChatAttachmentAdmission,
  ObserveElementDirective,
} from "../../media/attachments/attachment-admission";
import { createMediaModel } from "../../media/attachments/media-model";
import type { SentCommentSource } from "../../media/attachments/message-attachments";
import { CommentPreviewChip, CommentPreviewRow } from "./chat-comment-preview";

registerEnglishCatalog(registerChatMessageMetadataEnglish);
registerEnglishCatalog(registerChatComposerEnglish);

type SentCommentSnapshot = {
  readonly preview: CommentPreview;
  readonly src: string;
  readonly sizeBytes?: number;
};
type ObservedSource = SentCommentSource & {
  readonly snapshot: ChatMediaResource<SentCommentSnapshot>;
};
/** Null for a file that turned out to be no comment, undefined while it is not read. */
type ReadComment = CommentPreview | null | undefined;

const messageOf = (options: ImageRenderOptions) =>
  options.messageSendId ?? options.canonicalMessageKey ?? options.messageId;

/** The comments of one message for one connection, account and session. */
@Component({
  selector: "app-admitted-sent-comments",
  imports: [
    CommentPreviewChip,
    CommentPreviewRow,
    NgTemplateOutlet,
    ObserveElementDirective,
    Tooltip,
    TranslatePipe,
  ],
  template: `
    @if (inline()) {
      <div class="chat-sent-comments-inline" [appObserveElement]="admission().observeElement">
        @for (comment of previews(); track $index) {
          @if (comment) {
            <div class="chat-sent-comments-inline__item">
              <blockquote [attr.aria-label]="'chat.messages.annotationSelectedText' | t">
                <button
                  type="button"
                  class="chat-sent-comments-inline__selection"
                  [appTooltip]="selection"
                  [appTooltipOptions]="selectionTooltip"
                >
                  <ng-container>{{ comment.text }}</ng-container>
                </button>
                <ng-template #selection>
                  <div
                    class="chat-comment-preview__scroll"
                    tabindex="0"
                    role="region"
                    [attr.aria-label]="'chat.messages.annotationSelectedText' | t"
                  >
                    <ng-container>{{ comment.text }}</ng-container>
                  </div>
                </ng-template>
              </blockquote>
              @if (comment.comment; as text) {
                <div class="chat-sent-comments-inline__comment">{{ text }}</div>
              }
            </div>
          } @else if (comment === undefined) {
            <span class="muted">{{ "common.loading" | t }}</span>
          }
        }
      </div>
    } @else if (count() > 0) {
      <app-comment-preview-chip
        [count]="count()"
        [elementRef]="admission().observeElement"
        (reveal)="reveal()"
      >
        <ol class="chat-comment-preview__list" role="list">
          @for (comment of previews(); track $index) {
            @if (comment) {
              <li appCommentPreviewRow [comment]="comment"></li>
            } @else if (comment === undefined) {
              <li class="chat-comment-preview__item muted">{{ "common.loading" | t }}</li>
            }
          }
        </ol>
      </app-comment-preview-chip>
    }
    @for (item of comments(); track $index) {
      @if (previews()[$index] === null) {
        <ng-container
          [ngTemplateOutlet]="fallback()"
          [ngTemplateOutletContext]="{ $implicit: item }"
        />
      }
    }
  `,
  host: { style: "display: contents" },
  styleUrl: "./styles/sent-comments.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AdmittedSentComments {
  readonly authority = input.required<string>();
  readonly comments = input.required<readonly AttachmentItem[]>();
  readonly inline = input.required<boolean>();
  readonly options = input.required<ImageRenderOptions>();
  readonly resolve = input.required<(item: AttachmentItem) => SentCommentSource>();
  readonly fallback = input.required<TemplateRef<{ readonly $implicit: AttachmentItem }>>();

  protected readonly selectionTooltip: TooltipOptions = {
    placement: "top-start",
    describe: false,
    openOnClick: true,
    class: "chat-comment-preview",
  };

  private readonly gate = createChatAttachmentAdmission(
    () =>
      JSON.stringify(
        this.comments().map(({ attachment }) => [attachment.url, attachment.artifactId]),
      ),
    () => !this.comments().some((item) => needsAttachmentSourceAdmission(item.attachment)),
  );
  protected readonly admission = this.gate.admission;
  private readonly revealed = signal(false);

  private readonly sources = createMediaModel(
    () => this.options(),
    () => this.authority(),
    (options): readonly ObservedSource[] =>
      this.comments().map((item) => {
        const { attachment } = item;
        const scope = JSON.stringify([
          options.resourceBasePath,
          options.sessionKey,
          options.agentId,
          messageOf(options),
          attachment.url,
        ]);
        const snapshot = observeChatMediaResource<SentCommentSnapshot>(
          "comment-preview",
          JSON.stringify([
            this.authority(),
            options.messageId,
            options.canonicalMessageKey,
            attachment,
          ]),
          options.onMediaChange,
          scope,
          scope,
        );
        return this.gate.admitted()
          ? { ...this.resolve()(item), snapshot }
          : { identity: attachment.url, pending: true, snapshot };
      }),
  );
  /** Changes only when something else has to be read. */
  private readonly request = computed(
    () => {
      const { messageId, canonicalMessageKey } = this.options();
      const sources = this.sources();
      return {
        key: JSON.stringify([
          messageId,
          canonicalMessageKey,
          sources.map(({ snapshot: _snapshot, ...source }) => source),
        ]),
        sources,
      };
    },
    { equal: (before, next) => before.key === next.key },
  );
  private readonly wanted = computed(() => this.inline() || this.revealed());
  protected readonly previews = linkedSignal<
    { readonly sources: readonly ObservedSource[]; readonly wanted: boolean },
    readonly ReadComment[]
  >({
    source: () => ({ sources: this.request().sources, wanted: this.wanted() }),
    computation: ({ sources, wanted }, previous) =>
      sources.map((source, index) => {
        if (!source.src && !source.pending) {
          return null;
        }
        return wanted ? (source.snapshot.value?.preview ?? previous?.value[index]) : undefined;
      }),
  });
  protected readonly count = computed(
    () => this.previews().filter((comment) => comment !== null).length,
  );

  constructor() {
    effect((onCleanup) => {
      const { sources } = this.request();
      const wanted = this.wanted();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      untracked(() => {
        sources.forEach((source, index) => {
          if (!source.src && !source.pending) {
            source.snapshot.value = undefined;
            source.snapshot.retainUntil = undefined;
          } else if (wanted) {
            void this.read(source, index, controller.signal);
          }
        });
      });
    });
  }

  protected reveal(): void {
    this.revealed.set(true);
    this.admission().onAdmit();
  }

  private async read(source: ObservedSource, index: number, signal: AbortSignal): Promise<void> {
    const { src, sizeBytes, snapshot } = source;
    if (!src || (snapshot.value?.src === src && snapshot.value.sizeBytes === sizeBytes)) {
      return;
    }
    const preview = await readAttachmentText(src, sizeBytes, signal).then(
      (text) => parseCommentAttachment(text),
      () => null,
    );
    if (signal.aborted) {
      return;
    }
    if (isChatMediaResourceCurrent(snapshot)) {
      snapshot.value = preview
        ? { preview, src, ...(sizeBytes === undefined ? {} : { sizeBytes }) }
        : undefined;
      snapshot.retainUntil = preview ? Infinity : undefined;
    }
    this.previews.update((values) =>
      values.map((value, position) => (position === index ? preview : value)),
    );
  }
}

/**
 * The comments that were sent with a message: one chip with a card or, where the message has nothing
 * else, as text. The files are read when the reader looks at them. A file that is no comment is
 * drawn with `fallback`.
 *
 *     <ng-template #sentComments let-sent>
 *       <openclaw-chat-sent-comments
 *         [comments]="sent.comments" [inline]="sent.inline" [options]="sent.options"
 *         [resolve]="sent.resolve" [fallback]="sent.fallback" />
 *     </ng-template>
 *     <app-assistant-attachments [sentComments]="sentComments" … />
 *
 * Port of ui/src/pages/chat/components/chat-sent-comments.tsx.
 */
@Component({
  selector: "openclaw-chat-sent-comments",
  imports: [AdmittedSentComments],
  template: `
    @for (authority of authorities(); track authority) {
      <app-admitted-sent-comments
        [authority]="authority"
        [comments]="comments()"
        [inline]="inline()"
        [options]="options()"
        [resolve]="resolve()"
        [fallback]="fallback()"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SentCommentAttachments {
  readonly comments = input.required<readonly AttachmentItem[]>();
  readonly inline = input(false);
  readonly options = input.required<ImageRenderOptions>();
  readonly resolve = input.required<(item: AttachmentItem) => SentCommentSource>();
  readonly fallback = input.required<TemplateRef<{ readonly $implicit: AttachmentItem }>>();

  /** One at most. Another one starts again: what was read before may not be for this reader. */
  protected readonly authorities = computed(() => {
    const comments = this.comments();
    const options = this.options();
    return comments.length === 0
      ? []
      : [
          JSON.stringify([
            options.sessionKey,
            options.agentId,
            options.connectionEpoch,
            options.resourceBasePath,
            options.authToken,
            options.policyKey,
            comments.map(({ attachment }) => [attachment.kind, attachment.label]),
            messageOf(options) ?? comments.map((item) => item.attachment.url),
          ]),
        ];
  });
}
