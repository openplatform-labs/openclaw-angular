import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { openAttachmentCardFromClick } from "@ui/pages/chat/components/chat-attachment-card.ts";
import { safeMediaAttachmentHref } from "@ui/pages/chat/components/chat-attachment-href.ts";
import { observeChatAttachmentViewport } from "@ui/pages/chat/components/chat-attachment-viewport.ts";
import type { ChatMediaPlaybackMode } from "@ui/pages/chat/components/chat-media-playback.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { AttachmentCardHeader } from "../attachments/attachment-card-header";
import { AttachmentContextCopyDirective } from "../attachments/attachment-context-copy";
import { CompactAttachmentCard } from "../attachments/compact-attachment-card";
import { playbackOrNative, textOrEmpty, tokenOrNull } from "./media-inputs";
import { VideoPlayback } from "./video-playback";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

/**
 * Plays a video file. It loads once it is near the viewport.
 *
 * Port of ui/src/pages/chat/components/chat-video-player.tsx.
 */
@Component({
  selector: "openclaw-chat-video-player",
  imports: [
    AttachmentCardHeader,
    AttachmentContextCopyDirective,
    CompactAttachmentCard,
    IconDirective,
    TranslatePipe,
  ],
  templateUrl: "./chat-video-player.html",
  styleUrls: ["./styles/media-preparing.css", "./chat-video-player.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatVideoPlayer {
  readonly src = input("", { transform: textOrEmpty });
  /** Fills the side panel: shows its outline while the first picture loads. */
  readonly preview = input(false, { transform: booleanAttribute });
  readonly autoplay = input(false, { transform: booleanAttribute });
  /** Names the file apart from its ticket, so that a renewed `src` keeps the position. */
  readonly sourceIdentity = input("", { transform: textOrEmpty });
  readonly label = input("");
  readonly mimeType = input("", { transform: textOrEmpty });
  readonly playbackMode = input<ChatMediaPlaybackMode, ChatMediaPlaybackMode | undefined>(
    "native",
    { alias: "playback", transform: playbackOrNative },
  );
  readonly authToken = input<string | null, string | null | undefined>(null, {
    transform: tokenOrNull,
  });
  readonly sizeBytes = input<number>();
  readonly mediaWidth = input<number>();
  readonly mediaHeight = input<number>();
  /** Shows the playable address in a larger viewer. */
  readonly onExpand = input<(src: string) => void>();
  /** Opens the file elsewhere when it cannot be played here. */
  readonly onFallbackExpand = input<() => void>();
  readonly mediaLoaded = output();

  protected readonly icons = iconData;
  protected readonly playback = new VideoPlayback(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    computed(() => ({
      src: this.src(),
      sourceIdentity: this.sourceIdentity(),
      playback: this.playbackMode(),
      authToken: this.authToken(),
    })),
    this.autoplay,
  );
  private readonly media = viewChild<ElementRef<HTMLVideoElement>>("media");
  private readonly card = viewChild<ElementRef<HTMLElement>>("card");
  private readonly header = viewChild(AttachmentCardHeader);

  protected readonly name = computed(() => this.label().trim() || t("chat.attachments.video"));
  protected readonly unavailable = computed(() => this.playback.readiness() === "unavailable");
  protected readonly preparing = computed(
    () => this.playback.readiness() === "preparing" && !this.preview(),
  );
  protected readonly loading = computed(() => this.preview() && !this.playback.frameReady());
  protected readonly downloadHref = computed(() => safeMediaAttachmentHref(this.src()));
  protected readonly opens = computed(() =>
    this.onExpand() && this.playback.readySource() ? this.expand : undefined,
  );
  protected readonly ratio = computed(() => {
    const width = this.mediaWidth();
    const height = this.mediaHeight();
    return width && height ? `${width} / ${height}` : this.preview() ? "16 / 9" : null;
  });

  constructor() {
    afterRenderEffect((onCleanup) => {
      const media = this.media()?.nativeElement;
      if (media) {
        onCleanup(untracked(() => this.playback.attach(media)));
      }
    });
    afterRenderEffect((onCleanup) => {
      const card = this.card()?.nativeElement;
      if (card) {
        onCleanup(
          untracked(() => observeChatAttachmentViewport(card, () => this.playback.cameNear())),
        );
      }
    });
  }

  protected cardClicked(event: MouseEvent): void {
    openAttachmentCardFromClick(event, this.opens());
  }

  protected metadataLoaded(media: HTMLVideoElement): void {
    this.playback.metadataLoaded(media);
    this.mediaLoaded.emit();
  }

  /** The larger viewer returns the focus to the button that opened it. */
  private readonly expand = (): void => {
    const source = this.playback.readySource();
    if (!source) {
      return;
    }
    this.playback.pause();
    this.header()?.expandButton()?.nativeElement.focus({ preventScroll: true });
    this.onExpand()?.(source);
  };
}
