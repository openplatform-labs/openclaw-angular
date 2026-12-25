import { NgTemplateOutlet } from "@angular/common";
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
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { openAttachmentCardFromClick } from "@ui/pages/chat/components/chat-attachment-card.ts";
import { safeMediaAttachmentHref } from "@ui/pages/chat/components/chat-attachment-href.ts";
import { resampleChatAudioWaveformPeaks } from "@ui/pages/chat/components/chat-audio-waveform.ts";
import type { ChatMediaPlaybackMode } from "@ui/pages/chat/components/chat-media-playback.ts";
import { observeResize } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { AttachmentCardHeader } from "../attachments/attachment-card-header";
import { AttachmentContextCopyDirective } from "../attachments/attachment-context-copy";
import { CompactAttachmentCard } from "../attachments/compact-attachment-card";
import { AudioPlayback } from "./audio-playback";
import { playbackOrNative, textOrEmpty, tokenOrNull } from "./media-inputs";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

function formatMediaTime(seconds: number): string {
  const whole = Math.floor(Number.isFinite(seconds) && seconds >= 0 ? seconds : 0);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Plays an audio file, a voice note or a recording. Only one of them plays at a time.
 *
 * Port of ui/src/pages/chat/components/chat-audio-player.tsx.
 */
@Component({
  selector: "openclaw-chat-audio-player",
  imports: [
    AttachmentCardHeader,
    AttachmentContextCopyDirective,
    CompactAttachmentCard,
    IconButton,
    IconDirective,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./chat-audio-player.html",
  // A voice note has the frame of a card without the header that brings its styles along.
  styleUrls: [
    "../attachments/styles/attachment-card.css",
    "./styles/media-preparing.css",
    "./chat-audio-player.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAudioPlayer {
  readonly src = input("", { transform: textOrEmpty });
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
  readonly serverDurationMs = input<number>();
  /** The small player without a name, for a message that was spoken. */
  readonly voiceNote = input(false, { transform: booleanAttribute });
  /** Without a frame and a volume button, for a recording inside the bubble of its author. */
  readonly recording = input(false, { transform: booleanAttribute });
  /** The words of the recording. */
  readonly caption = input<string>();
  /** Opens the file elsewhere. The button is only there with a function. */
  readonly onExpand = input<() => void>();
  readonly mediaLoaded = output();

  protected readonly icons = iconData;
  protected readonly playback = new AudioPlayback(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    computed(() => ({
      src: this.src(),
      sourceIdentity: this.sourceIdentity(),
      playback: this.playbackMode(),
      authToken: this.authToken(),
      sizeBytes: this.sizeBytes(),
      serverDurationMs: this.serverDurationMs(),
    })),
    this.recording,
  );
  private readonly media = viewChild<ElementRef<HTMLAudioElement>>("media");
  private readonly waveform = viewChild<ElementRef<HTMLElement>>("waveform");
  private readonly waveformWidth = signal(0, {
    equal: (previous, next) => Math.abs(next - previous) < 0.5,
  });

  protected readonly unavailable = computed(() => this.playback.readiness() === "unavailable");
  protected readonly preparing = computed(() => {
    const readiness = this.playback.readiness();
    return readiness === "preparing" || readiness === "checking";
  });
  protected readonly downloadHref = computed(() => safeMediaAttachmentHref(this.src()));
  protected readonly opens = computed(() => (this.voiceNote() ? undefined : this.onExpand()));
  protected readonly bars = computed(() => {
    const quiet = this.voiceNote() && !this.recording();
    return resampleChatAudioWaveformPeaks(this.playback.peaks(), this.waveformWidth()).map(
      (peak) => (quiet ? 6 + peak * 8 : Math.max(2, peak * 20)),
    );
  });
  protected readonly seekValue = computed(() => {
    const time = this.playback.currentTime();
    return Math.min(time, this.playback.duration() || time);
  });
  protected readonly timeLabel = computed(
    () =>
      `${formatMediaTime(this.playback.currentTime())} / ${formatMediaTime(this.playback.duration())}`,
  );
  protected readonly clipTime = computed(() =>
    formatMediaTime(this.playback.currentTime() || this.playback.duration()),
  );

  constructor() {
    afterRenderEffect((onCleanup) => {
      const media = this.media()?.nativeElement;
      if (media) {
        onCleanup(untracked(() => this.playback.attach(media)));
      }
    });
    afterRenderEffect((onCleanup) => {
      const waveform = this.waveform()?.nativeElement;
      if (!waveform) {
        return;
      }
      this.waveformWidth.set(waveform.getBoundingClientRect().width);
      if (typeof ResizeObserver !== "undefined") {
        onCleanup(
          observeResize([waveform], ([entry]) => {
            if (entry) {
              this.waveformWidth.set(entry.contentRect.width);
            }
          }),
        );
      }
    });
  }

  protected cardClicked(event: MouseEvent): void {
    openAttachmentCardFromClick(event, this.opens());
  }

  protected metadataLoaded(media: HTMLAudioElement): void {
    this.playback.metadataLoaded(media);
    this.mediaLoaded.emit();
  }

  protected seeked(event: Event): void {
    this.playback.seekTo(Number((event.target as HTMLInputElement).value));
  }

  protected playerKeydown(event: KeyboardEvent): void {
    const { key, target } = event;
    const onSlider = target instanceof HTMLInputElement && target.type === "range";
    if (target !== event.currentTarget && !onSlider) {
      return;
    }
    if (!onSlider && key === " ") {
      event.preventDefault();
      this.playback.toggle();
    } else if (key === "ArrowLeft" || (onSlider && key === "ArrowDown")) {
      event.preventDefault();
      this.playback.step(-1);
    } else if (key === "ArrowRight" || (onSlider && key === "ArrowUp")) {
      event.preventDefault();
      this.playback.step(1);
    }
  }
}
