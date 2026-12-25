import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { currentAttachments } from "@ui/pages/chat/components/chat-attachment-draft.ts";
import { openResolvedImage } from "@ui/pages/chat/components/chat-image-presentation.ts";
import type { AttachmentSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { pastedTextActions } from "../../composer-menus/attachments/pasted-text";
import {
  AttachmentPreviewSkeleton,
  AttachmentStateCard,
  CompactAttachmentCard,
} from "../../media/attachments";
import { ChatAudioPlayer } from "../../media/players/chat-audio-player";
import { ChatVideoPlayer } from "../../media/players/chat-video-player";
import { ChatPdfPreview, ChatTextAttachment, FileDownloadButton } from "../../media/previews";
import { useSessionPanelRailStyles } from "../files/side-file-styles";
import { createAttachmentPreview } from "./attachment-preview";
import { DETAIL_PANEL } from "./detail-context";
import { FileSessionMenu } from "./file-action-menu";
import { attachToSessionAction } from "./file-actions";
import { SidebarFileMobileImageControls, SidebarFileMobileRail } from "./file-mobile-controls";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

/** The reader, player or card of an attachment. Source: AttachmentPreview in chat-sidebar-attachment.tsx. */
@Component({
  selector: "app-sidebar-attachment-preview",
  imports: [
    AttachmentPreviewSkeleton,
    AttachmentStateCard,
    ChatAudioPlayer,
    ChatPdfPreview,
    ChatTextAttachment,
    ChatVideoPlayer,
    CompactAttachmentCard,
    FileDownloadButton,
    IconButton,
    IconDirective,
    SidebarFileMobileImageControls,
    SidebarFileMobileRail,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-attachment-preview.html",
  // The actions of a pasted text look as they do in the message field.
  styleUrl: "../../composer-menus/attachments/styles/attachment-tiles.css",
  host: { "[style.display]": "'contents'" },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SidebarAttachmentPreview {
  readonly content = input.required<AttachmentSidebarContent>();

  private readonly context = inject(DETAIL_PANEL);
  protected readonly mobile = this.context.mobile;
  protected readonly props = this.context.props;
  protected readonly preview = createAttachmentPreview(() => ({
    content: this.content(),
    runtime: this.props().attachmentRuntime,
  }));
  protected readonly model = this.preview.model;
  protected readonly icons = { download: iconData.download, remove: iconData.trash };
  protected readonly formatUiError = formatUiError;
  protected readonly rail = computed(() => ({
    back: this.props().fileBack,
    actions: attachToSessionAction(this.context.panel.attachment),
  }));
  /** The players keep their position while it stays the same. */
  protected readonly mediaIdentity = computed(
    () => this.content().sourceIdentity ?? this.content().src ?? this.model().src ?? "",
  );
  protected readonly expandImage = computed(() => {
    const { src, showsImage } = this.model();
    const onOpenImage: ((item: ImageLightboxItem) => void) | null | undefined =
      this.props().onOpenImage;
    return this.mobile() && onOpenImage && showsImage && src
      ? () => openResolvedImage(onOpenImage, src, this.content().title)
      : null;
  });
  /** A pasted text of the draft can go back into the message field, or away. */
  protected readonly pastedText = computed(() => {
    const { plainText, sourceIdentity } = this.content();
    const chat = this.props().attachmentChat;
    const attachment =
      chat && plainText
        ? currentAttachments(chat).find((entry) => entry.id === sourceIdentity)
        : undefined;
    return chat && attachment ? pastedTextActions(attachment, () => chat) : null;
  });
}

/** An attachment in the detail panel. Source: chat-sidebar-attachment.tsx. */
@Component({
  selector: "div[appSidebarAttachment]",
  imports: [
    CompactAttachmentCard,
    FileDownloadButton,
    FileSessionMenu,
    IconDirective,
    SidebarAttachmentPreview,
    SidebarFileMobileRail,
    TranslatePipe,
  ],
  template: `
    @let file = content().file;
    @if (!mobile() && (file || attachment.command())) {
      <div class="sidebar-file-view__path-bar session-panel-rail" data-presentation="desktop">
        <span class="sidebar-file-view__path-field">{{ content().title }}</span>
        <div class="session-panel-rail__actions">
          @if (file) {
            <app-file-download-button
              buttonClass="session-panel-rail__button"
              [scopeKey]="content().sourceIdentity ?? file.path"
              [download]="file.download"
            />
          }
          <app-file-session-menu [attachment]="attachment" />
        </div>
      </div>
    }
    @if (content().download) {
      @if (mobile()) {
        <div
          appSidebarFileMobileRail
          [name]="content().title"
          [identity]="content().sourceIdentity ?? content().title"
          [back]="back()"
          [actions]="actions()"
        >
          <button
            type="button"
            class="sidebar-file-mobile__button"
            [attr.aria-label]="'chat.mediaPlayer.download' | t: { filename: content().title }"
            [attr.aria-busy]="download.pending()"
            [disabled]="download.pending()"
            (click)="download.start()"
          >
            <svg [appIcon]="downloadIcon"></svg>
          </button>
        </div>
      }
      <app-compact-attachment-card
        kind="document"
        [label]="content().title"
        [mimeType]="content().mimeType ?? undefined"
        [sizeBytes]="content().sizeBytes"
        [downloadPending]="download.pending()"
        [onDownload]="startDownload"
      />
      @if (download.error(); as error) {
        <div class="sidebar-attachment-preview__error" role="alert">
          {{ formatUiError(error.cause) }}
        </div>
      }
    } @else {
      <app-sidebar-attachment-preview [content]="content()" />
    }
  `,
  host: { class: "sidebar-attachment-preview" },
  styleUrls: ["../../media/previews/styles/attachment-preview.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAttachment {
  readonly content = input.required<AttachmentSidebarContent>({ alias: "appSidebarAttachment" });

  private readonly context = inject(DETAIL_PANEL);
  protected readonly mobile = this.context.mobile;
  protected readonly attachment = this.context.panel.attachment;
  protected readonly download = this.context.attachmentDownload;
  protected readonly startDownload = () => this.download.start();
  protected readonly downloadIcon = iconData.download;
  protected readonly formatUiError = formatUiError;
  protected readonly back = computed(() => this.context.props().fileBack);
  protected readonly actions = computed(() => attachToSessionAction(this.attachment));

  constructor() {
    useSessionPanelRailStyles();
  }
}
