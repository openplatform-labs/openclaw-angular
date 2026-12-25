import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { requestVideoPoster } from "@ui/lib/media/video-poster.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { attachmentContextCopyRef } from "@ui/pages/chat/components/chat-attachment-context-copy.ts";
import { observeChatAttachmentViewport } from "@ui/pages/chat/components/chat-attachment-viewport.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";

registerEnglishCatalog(registerChatMediaEnglish);

/**
 * A video as a tile: its first picture, its name, and a button that plays it. The picture is made
 * near the viewport and given back when the tile scrolls away.
 *
 * Port of ui/src/pages/chat/components/chat-message-video-preview-solid.tsx.
 */
@Component({
  selector: "app-message-video-preview",
  imports: [IconDirective, TranslatePipe],
  template: `
    <button
      #button
      type="button"
      class="chat-message-image-button"
      [attr.aria-label]="('chat.mediaPlayer.play' | t) + ': ' + label()"
      [title]="label()"
      [disabled]="!src()"
      (click)="openRequest.emit()"
    >
      @if (posterUrl(); as url) {
        <img
          class="chat-message-image"
          [src]="url"
          [alt]="label()"
          (load)="onPoster()?.(true)"
          (error)="posterFailed.set(true)"
        />
      } @else {
        <span class="chat-message-image chat-video-preview__placeholder"></span>
      }
      <span class="chat-video-preview__play" aria-hidden="true">
        <svg [appIcon]="icons.play"></svg>
      </span>
      <span class="chat-video-preview__filename" aria-hidden="true"
        ><bdi>{{ label() }}</bdi></span
      >
    </button>
    @if (src(); as href) {
      <a
        class="chat-video-preview__download chat-image-action"
        [href]="href"
        [attr.download]="label()"
        target="_blank"
        rel="noreferrer"
        [attr.aria-label]="'chat.mediaPlayer.download' | t: { filename: label() }"
        [title]="'chat.mediaPlayer.download' | t: { filename: label() }"
      >
        <svg [appIcon]="icons.download"></svg>
      </a>
    }
  `,
  host: { class: "chat-video-preview__content chat-video-preview__content--poster" },
  styleUrls: [
    "./styles/message-images.css",
    "./styles/image-actions.css",
    "./styles/video-preview.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageVideoPreview {
  /** Another key asks for another picture. The picture is saved under it. */
  readonly posterKey = input.required<string>();
  readonly src = input<string>();
  /** The browser can play the file, so it can also read a picture from it. */
  readonly native = input.required<boolean>();
  readonly quickTimeSize = input<number>();
  readonly gallery = input<boolean>();
  readonly label = input.required<string>();
  readonly openRequest = output();
  /** The picture shows, or it was given back, also because the tile goes away. */
  readonly onPoster = input<(loaded: boolean) => void>();

  protected readonly icons = iconData;
  protected readonly posterUrl = signal<string | undefined>(undefined);
  protected readonly posterFailed = linkedSignal({
    source: this.posterKey,
    computation: () => false,
  });
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>("button");
  private readonly transcript = inject(TranscriptRowContext, { optional: true });
  private readonly wantsPoster = computed(
    () =>
      (this.transcript?.presented() ?? true) &&
      !this.posterFailed() &&
      !(this.src() && !this.native() && !this.quickTimeSize()),
  );

  constructor() {
    attachmentContextCopyRef(() => ({ name: this.label(), href: this.src() }))(
      inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    );
    effect((onCleanup) => {
      const key = this.posterKey();
      const target = this.button()?.nativeElement;
      if (target && this.wantsPoster()) {
        onCleanup(untracked(() => this.watchPoster(key, target)));
      }
    });
  }

  private watchPoster(key: string, target: HTMLElement): () => void {
    let active = true;
    let controller: AbortController | undefined;
    let current: string | undefined;
    const release = () => {
      controller?.abort();
      controller = undefined;
      if (current) {
        untracked(this.onPoster)?.(false);
        URL.revokeObjectURL(current);
        current = undefined;
      }
      this.posterUrl.set(undefined);
    };
    const request = () => {
      const src = untracked(this.src);
      if (!active || controller || !src) {
        return;
      }
      const { signal: aborted } = (controller = new AbortController());
      const gallery = untracked(this.gallery);
      void requestVideoPoster({
        key,
        src,
        quickTimeSize: untracked(this.quickTimeSize),
        width: gallery ? 256 : 400,
        height: gallery ? 256 : 225,
        signal: aborted,
      }).then((blob) => {
        if (aborted.aborted) {
          return;
        }
        if (blob) {
          current = URL.createObjectURL(blob);
          this.posterUrl.set(current);
        } else {
          this.posterFailed.set(true);
        }
      });
    };
    const stop = observeChatAttachmentViewport(target, request, () => active && release());
    return () => {
      active = false;
      stop();
      release();
    };
  }
}
