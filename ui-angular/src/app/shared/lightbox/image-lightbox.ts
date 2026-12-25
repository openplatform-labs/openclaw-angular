import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  inputBinding,
  linkedSignal,
  output,
  outputBinding,
  untracked,
  viewChild,
  ViewContainerRef,
} from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { lazyComponent } from "../content-views/lazy-component";
import { MODAL_DIALOG_TAG, ModalDialogElement } from "../dialogs/modal-dialog.element";
import { LazyViewError } from "../ui/lazy-view-error";

export type {
  ImageLightboxGallery,
  ImageLightboxItem,
} from "@ui/components/image-lightbox.types.ts";

export const IMAGE_LIGHTBOX_CLOSE_EVENT = "image-lightbox-close";

/**
 * The viewer for images, videos and the files of a preview, over the whole window:
 *
 *     <openclaw-image-lightbox [item]="shown()" (closeRequest)="shown.set(null)" />
 *
 * It shows while there is an item, and its code loads with the first one. The caller releases what
 * it opened the viewer with. The element also dispatches image-lightbox-close, which bubbles.
 */
@Component({
  selector: "openclaw-image-lightbox",
  imports: [LazyViewError],
  template: `
    <ng-container #content />
    @if (item() && viewer.failure(); as failure) {
      <div #problem class="problem">
        <app-lazy-view-error
          inline
          closable
          [error]="failure.error"
          [subtitle]="failedTitle()"
          (retry)="viewer.load()"
          (dismiss)="dismissProblem()"
        />
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .problem {
      position: fixed;
      right: 1rem;
      bottom: 1rem;
      z-index: var(--z-toast);
      width: min(420px, calc(100vw - 2rem));
      border-radius: var(--radius-lg);
      background: var(--bg-elevated);
      box-shadow: var(--shadow-lg);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageLightbox {
  readonly item = input<ImageLightboxItem | null | undefined>(null);
  /** What the picture shows, for assistive technology. */
  readonly description = input("");
  readonly closeRequest = output();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly content = viewChild.required("content", { read: ViewContainerRef });
  private readonly problem = viewChild<ElementRef<HTMLElement>>("problem");
  protected readonly viewer = lazyComponent(() =>
    import("./image-lightbox-content").then((module) => module.ImageLightboxContent),
  );
  /** Keeps the last item, because the view is refreshed once more before it goes. */
  private readonly shown = linkedSignal<
    ImageLightboxItem | null | undefined,
    ImageLightboxItem | null
  >({
    source: this.item,
    computation: (item, previous) => item ?? previous?.value ?? null,
  });
  private readonly open = computed(() => Boolean(this.item()));
  private closed = false;
  /** Changes with an item that comes so soon after a closing that `open` has not changed. */
  private readonly dialog = linkedSignal<ImageLightboxItem | null | undefined, number>({
    source: this.item,
    computation: (item, previous) => (previous?.value ?? 0) + (item && this.closed ? 1 : 0),
  });
  protected readonly failedTitle = computed(() => {
    const item = this.item();
    return item?.gallery?.filePreview?.initial.title ?? item?.title;
  });

  constructor() {
    effect((onCleanup) => {
      this.dialog();
      if (!this.open()) {
        return;
      }
      const component = this.viewer.component();
      if (!component) {
        untracked(() => this.viewer.load());
        return;
      }
      this.closed = false;
      const container = untracked(this.content);
      untracked(() =>
        container.createComponent(component, {
          bindings: [
            inputBinding("item", this.shown),
            inputBinding("description", this.description),
            outputBinding("closeRequest", () => this.close()),
          ],
        }),
      );
      onCleanup(() => container.clear());
    });
    afterRenderEffect((onCleanup) => {
      const problem = this.problem()?.nativeElement;
      if (problem) {
        onCleanup(untracked(() => this.presentProblem(problem)));
      }
    });
  }

  protected dismissProblem(): void {
    this.item()?.gallery?.filePreview?.returnFocusTarget.focus({ preventScroll: true });
    this.close();
  }

  private close(): void {
    this.closed = true;
    this.closeRequest.emit();
    this.host.dispatchEvent(
      new CustomEvent(IMAGE_LIGHTBOX_CLOSE_EVENT, { bubbles: true, composed: true }),
    );
  }

  /** An open dialog makes the page inert, so the message goes into it and takes its Escape. */
  private presentProblem(problem: HTMLElement): () => void {
    const modal = this.host.closest(MODAL_DIALOG_TAG);
    const dialog = modal instanceof ModalDialogElement && modal.open ? modal : undefined;
    (dialog?.getOverlayContainer() ?? document.body).append(problem);
    return dialog
      ? listen(
          dialog,
          "modal-cancel",
          (event) => {
            if (event.target === dialog) {
              event.preventDefault();
              event.stopImmediatePropagation();
              this.dismissProblem();
            }
          },
          true,
        )
      : () => undefined;
  }
}
