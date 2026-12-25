import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from "@angular/core";
import { DomSanitizer, type SafeResourceUrl } from "@angular/platform-browser";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import type { YouTubeVideo } from "@ui/lib/chat/youtube-video.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { observeResize } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
/** YouTube allows no smaller player. */
const PLAYER_MIN_WIDTH = 200;
const activePlayers = new WeakMap<Document, () => void>();

/**
 * Shows a YouTube video by its picture. YouTube itself loads only after a click, and only one
 * player runs in a document.
 *
 * Port of ui/src/pages/chat/components/youtube-video-card.tsx.
 */
@Component({
  selector: "openclaw-youtube-video",
  imports: [IconButton, IconDirective, NgTemplateOutlet, TranslatePipe],
  templateUrl: "./youtube-video-card.html",
  styleUrl: "./youtube-video-card.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YouTubeVideoCard {
  /** From `parseYouTubeVideoUrl()`. Without it nothing is drawn. */
  readonly video = input<YouTubeVideo>();
  readonly videoTitle = input("");
  /** False when embedded pages may not run scripts: the card is then a link. */
  readonly enabled = input.required({ transform: booleanAttribute });

  private readonly injector = inject(Injector);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly previewButton = viewChild<ElementRef<HTMLButtonElement>>("previewButton");
  private readonly wideEnough = signal(true);
  private readonly watchUrl = computed(() => this.video()?.watchUrl);

  protected readonly icons = iconData;
  protected readonly title = computed(() => this.videoTitle().trim() || t("chat.youtube.video"));
  protected readonly canPlay = computed(() => this.enabled() && this.wideEnough());
  /** Another video, a stricter policy and a narrower place all end the playback. */
  protected readonly playing = linkedSignal({
    source: () => ({ url: this.watchUrl(), canPlay: this.canPlay() }),
    computation: () => false,
    equal: Object.is,
  });
  protected readonly thumbnailFailed = linkedSignal({
    source: this.watchUrl,
    computation: () => false,
  });
  protected readonly playerUrl = computed((): SafeResourceUrl | null => {
    const url = URL.parse(this.video()?.embedUrl ?? "");
    if (url?.origin !== PLAYER_ORIGIN) {
      return null;
    }
    url.searchParams.set("autoplay", "1");
    return this.sanitizer.bypassSecurityTrustResourceUrl(url.href);
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const stop = observeResize([this.host], ([entry]) => {
        if (entry) {
          this.wideEnough.set(entry.contentRect.width >= PLAYER_MIN_WIDTH);
        }
      });
      destroyRef.onDestroy(stop);
    });
    destroyRef.onDestroy(() => this.release());
  }

  protected start(): void {
    activePlayers.get(this.host.ownerDocument)?.();
    activePlayers.set(this.host.ownerDocument, this.stop);
    this.playing.set(true);
  }

  protected close(): void {
    this.stop();
    afterNextRender(() => this.previewButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private readonly stop = (): void => {
    this.release();
    this.playing.set(false);
  };

  private release(): void {
    if (activePlayers.get(this.host.ownerDocument) === this.stop) {
      activePlayers.delete(this.host.ownerDocument);
    }
  }
}
