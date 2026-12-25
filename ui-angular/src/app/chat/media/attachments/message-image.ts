import { NgComponentOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { ignoreOptionalImportFailure } from "@ui/app/stale-chunk-reload.ts";
import { isInlineImageSource } from "@ui/lib/chat/message-extract.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { imageTitle } from "@ui/pages/chat/components/chat-image-presentation.ts";
import {
  fitChatImagePreview,
  MIN_CHAT_IMAGE_PREVIEW_WIDTH,
  type ChatImagePreviewSize,
} from "@ui/pages/chat/components/chat-image-preview-size.ts";
import {
  openMessageImage,
  readImageOriginalBlob,
} from "@ui/pages/chat/components/chat-message-image-open.ts";
import { isLocalAssistantAttachmentSource } from "@ui/pages/chat/components/chat-message-local-media.ts";
import type {
  ImageBlock,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import { AssistantAttachmentStatusCard } from "./attachment-status-card";
import { createMessageImagePresentation } from "./image-presentation";

/** Copy and download. Without them the picture is still there. */
const imageActions = lazyComponent(() =>
  import("./image-actions").then(
    (module) => module.ChatImageActions,
    (error: unknown) => {
      ignoreOptionalImportFailure(error);
      throw error;
    },
  ),
);

/**
 * One picture of a message in its frame, which has its final size from the start. The element is
 * the frame. It loads near the viewport, and a click opens the lightbox.
 *
 * Port of ui/src/pages/chat/components/chat-image-frame.tsx and of MessageImage in
 * chat-message-images-solid.tsx. Messages use MessageImages.
 */
@Component({
  selector: "app-message-image",
  imports: [AssistantAttachmentStatusCard, NgComponentOutlet, TranslatePipe],
  template: `
    @for (key of keys(); track key) {
      @if (model(); as model) {
        @if (compact()) {
          <app-assistant-attachment-status-card
            [label]="image().fileName ?? image().alt ?? ('chat.imageLightbox.untitled' | t)"
            [retryTarget]="retryTarget()"
            [badge]="model.previewUnavailable ? '' : ('chat.attachments.unavailable' | t)"
            [reason]="
              model.previewUnavailable
                ? ('chat.attachments.previewUnavailable' | t)
                : (model.reason ?? '')
            "
            [path]="model.actions?.path"
            [onAllow]="model.actions?.onAllow"
            [onRetry]="model.actions?.onRetry"
          />
        } @else {
          <span class="chat-image-surface">
            <button
              #surface
              type="button"
              class="chat-message-image-button"
              [attr.aria-label]="'chat.imageLightbox.open' | t: { title: title() }"
              [attr.aria-disabled]="canRead() && model.previewUrl ? null : 'true'"
              (focus)="presenter()?.admit()"
              (click)="open($event)"
            >
              @if (!model.previewUrl) {
                <span class="chat-image-skeleton skeleton" aria-hidden="true"></span>
              }
            </button>
          </span>
        }
        @if (hasFileActions() && !pending() && actionsView(); as view) {
          <ng-container *ngComponentOutlet="view; inputs: actionInputs()" />
        }
      }
    }
  `,
  host: {
    "[class.chat-image-frame]": "!!model()",
    "[class.chat-image-frame--image]": "!!model()",
    "[class.chat-image-frame--managed]": "!!model()?.managed",
    "[class.chat-image-frame--small]": "small()",
    "[class.chat-image-frame--small-actions]": "small() && hasFileActions()",
    "[class.chat-image-frame--compact]": "compact()",
    "[class.chat-image-frame--compact-actions]": "compact() && hasFileActions()",
    "[style.--chat-image-width]": "width()",
    "[style.--chat-image-ratio]": "ratio()",
    "[attr.aria-busy]": 'model() ? (pending() ? "true" : "false") : null',
    "[attr.role]": 'pending() ? "status" : null',
    "[attr.aria-label]": "pending() ? loadingLabel() : null",
    "[hidden]": "!model()",
  },
  styleUrl: "./styles/message-images.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageImage {
  readonly image = input.required<ImageBlock>();
  readonly options = input.required<ImageRenderOptions>();
  /** Makes the picture smaller than it would be in a message. */
  readonly previewBounds = input<ChatImagePreviewSize>();

  private readonly transcript = inject(TranscriptRowContext, { optional: true });
  protected readonly presenter = createMessageImagePresentation(
    { image: this.image, options: this.options },
    () =>
      (this.transcript?.presented() ?? true) || isInlineImageSource(this.image().url) ? "" : null,
  );
  protected readonly model = computed(() => this.presenter()?.model());
  protected readonly keys = computed(() => {
    const key = this.model()?.key;
    return key ? [key] : [];
  });
  protected readonly title = computed(() => imageTitle(this.image()));
  protected readonly retryTarget = computed(
    () => this.image().fileName?.trim() || this.image().alt?.trim(),
  );
  protected readonly compact = computed(() => this.model()?.state === "unavailable");
  protected readonly pending = computed(() => this.model()?.state === "loading");
  protected readonly loadingLabel = computed(() => t("common.loading"));
  protected readonly canRead = computed(() => this.options().mediaReadAllowed !== false);
  protected readonly hasFileActions = computed(() => {
    const model = this.model();
    return (
      model !== undefined &&
      !model.originalUnavailable &&
      (model.managed ||
        (this.compact() && isLocalAssistantAttachmentSource(this.image().url ?? "")))
    );
  });

  private readonly dimensions = computed(() => {
    const size = this.model()?.previewSize;
    const bounds = this.previewBounds();
    return size && bounds && !this.compact() ? fitChatImagePreview(size, bounds) : size;
  });
  protected readonly small = computed(() => {
    const size = this.dimensions();
    return size !== undefined && !this.compact() && (size.width < 80 || size.height < 32);
  });
  protected readonly width = computed(() => {
    const size = this.dimensions();
    const least = this.compact() ? MIN_CHAT_IMAGE_PREVIEW_WIDTH : 0;
    return size ? `${Math.max(least, size.width)}px` : null;
  });
  protected readonly ratio = computed(() => {
    const size = this.dimensions();
    return size && !this.compact() ? `${size.width} / ${size.height}` : size ? "auto" : null;
  });

  protected readonly actionsView = imageActions.component;
  protected readonly actionInputs = computed(() => ({
    disabled: !this.canRead(),
    title: this.title(),
    readOriginalBlob: () => untracked(() => readImageOriginalBlob(this.image(), this.options())),
    overlay: !this.compact() && !this.small(),
  }));

  private readonly surface = viewChild<ElementRef<HTMLButtonElement>>("surface");

  constructor() {
    const frame = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const presenter = this.presenter();
      if (presenter && this.keys().length > 0) {
        untracked(() => presenter.observeFrame(frame));
        onCleanup(() => presenter.observeFrame(undefined));
      }
    });
    effect(() => {
      if (this.hasFileActions() && !this.pending()) {
        untracked(imageActions.load);
      }
    });
    let shown: HTMLImageElement | undefined;
    afterRenderEffect({
      write: () => {
        const button = this.surface()?.nativeElement;
        const presenter = this.presenter();
        const model = this.model();
        const next =
          button && presenter && model?.previewUrl
            ? presenter.renderPreviewElement(model.image, model.previewUrl, this.title())
            : undefined;
        if (shown !== next && shown?.parentElement) {
          shown.remove();
        }
        if (button && next && next.parentElement !== button) {
          button.append(next);
        }
        shown = next;
      },
    });
  }

  protected open(event: Event): void {
    event.stopPropagation();
    if (!this.canRead()) {
      return;
    }
    const { image, previewUrl, previewBlob } = this.model() ?? {};
    if (image && previewUrl) {
      openMessageImage(image, previewUrl, this.options(), undefined, undefined, previewBlob);
    } else {
      this.presenter()?.admit();
    }
  }
}
