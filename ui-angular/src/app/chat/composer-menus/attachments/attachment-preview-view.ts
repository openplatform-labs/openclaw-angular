import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  type TemplateRef,
  untracked,
} from "@angular/core";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { attachmentReadStatus, createAttachmentPreview } from "./attachment-preview";
import type { DraftCommentsContext } from "./attachment-preview-strip";

const strip = lazyComponent(() =>
  import("./attachment-preview-strip").then((module) => module.AttachmentPreviewStrip),
);

/**
 * The attachments of a draft, above its message field. Nothing without any.
 *
 *     <app-attachment-preview [controls]="controls()" />
 *     <app-attachment-read-status [controls]="controls()" />
 *
 * `controls` has to be a new object after each change of a read, as the pane makes it.
 *
 * Port of AttachmentPreview in ui/src/pages/chat/components/chat-attachments.tsx.
 */
@Component({
  selector: "app-attachment-preview",
  imports: [LazyViewError, NgComponentOutlet],
  template: `
    @if (preview()) {
      @if (view(); as view) {
        <ng-container *ngComponentOutlet="view; inputs: inputs()" />
      } @else if (failure(); as failure) {
        <app-lazy-view-error
          inline
          [error]="failure.error"
          [stale]="failure.stale"
          (retry)="retry(failure.stale)"
        />
      }
    }
  `,
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentPreview {
  readonly controls = input.required<ChatAttachmentControlsProps>();
  /** Draws the comments of the draft in one chip in front. */
  readonly comments = input<TemplateRef<DraftCommentsContext>>();

  protected readonly preview = createAttachmentPreview(this.controls);
  protected readonly view = strip.component;
  protected readonly failure = strip.failure;
  protected readonly inputs = computed(() => ({
    preview: this.preview(),
    comments: this.comments(),
  }));

  constructor() {
    const shown = computed(() => this.preview() !== null);
    effect(() => {
      if (shown()) {
        untracked(strip.load);
      }
    });
  }

  protected retry(stale: boolean): void {
    if (stale) {
      void retryStaleChunkReloadWhenReachable();
    } else {
      strip.load();
    }
  }
}

/** Tells a screen reader how many files are still read. Keep it in the page all the time. */
@Component({
  selector: "app-attachment-read-status",
  template: "{{ text() }}",
  host: {
    class: "chat-attachments-status sr-only",
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentReadStatus {
  readonly controls = input.required<ChatAttachmentControlsProps>();
  protected readonly text = computed(() => attachmentReadStatus(this.controls()));
}
