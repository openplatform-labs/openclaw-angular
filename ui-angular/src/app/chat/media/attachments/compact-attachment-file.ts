import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { resolveAttachmentFileIcon } from "@ui/pages/chat/components/chat-attachment-file-icon.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { AttachmentContextCopyDirective } from "./attachment-context-copy";

/** A file of a draft as it is shown. */
export type AttachmentFileView = {
  readonly name: string;
  readonly family: ReturnType<typeof resolveAttachmentFileIcon>["family"];
  /** Under the name: the kind of the file, and the size of a video. */
  readonly detail: string;
  /** A frame of a video, as an address. */
  poster?(): Promise<string | null>;
};

export type VideoPreparationState = {
  readonly state: "offer" | "compressing" | "error";
  /** From 0 to 1. */
  readonly progress?: number;
};

/** The first picture of a video in a draft, or how far it is made smaller. */
@Component({
  selector: "app-attachment-video-preview",
  imports: [IconDirective],
  template: `
    @if (preparation(); as preparation) {
      <span
        class="chat-attachment-video__placeholder"
        [class.chat-attachment-video__placeholder--error]="preparation.state === 'error'"
      >
        @if (preparation.state === "compressing") {
          <svg class="chat-attachment-compression-progress" viewBox="0 0 24 24">
            <circle class="chat-attachment-compression-progress__track" cx="12" cy="12" r="10.25" />
            <circle
              cx="12"
              cy="12"
              r="10.25"
              pathLength="100"
              [attr.stroke-dasharray]="(preparation.progress ?? 0) * 100 + ' 100'"
            />
          </svg>
        } @else {
          <svg [appIcon]="preparation.state === 'error' ? icons.alertTriangle : icons.play"></svg>
        }
      </span>
    } @else if (poster(); as src) {
      <img [src]="src" alt="" />
      <span class="chat-attachment-video__play"><svg [appIcon]="icons.play"></svg></span>
    } @else {
      <svg [appIcon]="icons.play"></svg>
    }
  `,
  host: { class: "chat-attachment-file__preview", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AttachmentVideoPreview {
  readonly file = input.required<AttachmentFileView>();
  readonly preparation = input<VideoPreparationState>();
  protected readonly icons = iconData;
  protected readonly poster = signal<string | null>(null);

  constructor() {
    effect((onCleanup) => {
      const file = this.file();
      if (this.preparation() || !file.poster) {
        return;
      }
      let current = true;
      onCleanup(() => (current = false));
      // The last picture stays until then, because the file is described anew while others load.
      file.poster().then(
        (url) => current && this.poster.set(url),
        () => undefined,
      );
    });
  }
}

/**
 * A file of a draft: icon or first picture, name, and its kind or the content of the element.
 * `[showTooltip]="false"` when the name is an excerpt of the content.
 *
 *     <app-compact-attachment-file [file]="file" />
 *     <app-compact-attachment-file [file]="file" [onOpen]="open"><button>…</button></app-compact-attachment-file>
 *
 * Port of CompactAttachmentFile in ui/src/pages/chat/components/chat-attachment-file.tsx.
 */
@Component({
  selector: "app-compact-attachment-file",
  imports: [AttachmentContextCopyDirective, AttachmentVideoPreview, IconDirective, Tooltip],
  template: `
    <div
      class="chat-attachment-file"
      [class.chat-attachment-file--video]="file().family === 'video'"
      [appAttachmentContextCopy]="{ name: file().name }"
      [appTooltip]="showTooltip() ? file().name : null"
      [appTooltipOptions]="tooltipOptions()"
      (click)="clicked($event)"
    >
      @if (file().family === "video") {
        <app-attachment-video-preview [file]="file()" [preparation]="videoPreparation()" />
      } @else {
        <span class="chat-attachment-file__icon" [attr.data-family]="file().family">
          <svg [appIcon]="file().family === 'audio' ? icons.music : icons.fileText"></svg>
        </span>
      }
      <span class="chat-attachment-file__body">
        @if (onOpen(); as open) {
          <button
            #openButton
            class="chat-attachment-file__name chat-attachment-file__open"
            type="button"
            [title]="file().name"
            (click)="open()"
          >
            {{ file().name }}
          </button>
        } @else {
          <span class="chat-attachment-file__name">{{ file().name }}</span>
        }
        <ng-content>
          <span class="chat-attachment-file__type">{{ file().detail }}</span>
        </ng-content>
      </span>
    </div>
  `,
  host: { "[style.display]": '"contents"' },
  styleUrls: ["./styles/attachment-file.css", "./styles/attachment-file-video.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompactAttachmentFile {
  readonly file = input.required<AttachmentFileView>();
  readonly videoPreparation = input<VideoPreparationState>();
  readonly showTooltip = input(true);
  readonly onOpen = input<() => void>();

  protected readonly icons = iconData;
  private readonly openButton = viewChild<ElementRef<HTMLButtonElement>>("openButton");
  /** The description belongs to the button, which has the focus. */
  protected readonly tooltipOptions = computed((): TooltipOptions =>
    this.onOpen() ? { descriptionTarget: () => this.openButton()?.nativeElement ?? null } : {},
  );

  protected clicked(event: Event): void {
    if (event.target instanceof Element && !event.target.closest("button")) {
      this.onOpen()?.();
    }
  }
}
