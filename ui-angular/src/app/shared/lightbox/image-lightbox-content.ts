import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import chevronLeft from "@carbon/icons/es/chevron--left/20.js";
import chevronRight from "@carbon/icons/es/chevron--right/20.js";
import close from "@carbon/icons/es/close/20.js";
import downloadIcon from "@carbon/icons/es/download/20.js";
import launch from "@carbon/icons/es/launch/20.js";
import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
import {
  downloadLightboxImage,
  externalLightboxImageUrl,
  lightboxImageDownloadKind,
  resolveLightboxOriginalUrl,
} from "@ui/components/image-lightbox-files.ts";
import { panImageWithKeyboard } from "@ui/components/image-lightbox-keyboard.ts";
import { createImageLightboxTransition } from "@ui/components/image-lightbox-transition.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { showToast } from "@ui/lib/toast.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { lazyComponent } from "../content-views/lazy-component";
import { ModalActions } from "../dialogs/modal-actions";
import { ModalDialog } from "../dialogs/modal-dialog";
import { LazyViewError } from "../ui/lazy-view-error";
import { createLightboxGallery, type LightboxSelection } from "./lightbox-gallery";
import { canSwipeVideo, exitVideoFullscreen, imageWidth, trapTab } from "./lightbox-dom";
import { StageGestures } from "./stage-gestures";

registerEnglishCatalog(registerChatMediaEnglish);

const DOUBLE_TAP_SCALE = 2.5;
const MAX_SCALE = 4;
const ZOOM_DURATION_MS = 200;
let instances = 0;

const SOURCE_FIELDS = [
  "src",
  "originalSrc",
  "gallery",
  "loadDisplayImage",
  "readOriginalBlob",
  "connectVideo",
  "width",
  "height",
  "kind",
] as const satisfies readonly (keyof ImageLightboxItem)[];

/** The viewer itself. ImageLightbox loads it with the first item. */
@Component({
  selector: "app-image-lightbox-content",
  imports: [
    IconDirective,
    LazyViewError,
    ModalActions,
    ModalDialog,
    NgComponentOutlet,
    TranslatePipe,
  ],
  templateUrl: "./image-lightbox-content.html",
  styleUrl: "./image-lightbox-content.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageLightboxContent {
  readonly item = input.required<ImageLightboxItem>();
  /** What the picture shows, for assistive technology. Not used for the items of a gallery. */
  readonly description = input("");
  readonly closeRequest = output();

  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly gallery = createLightboxGallery();
  private readonly crossfade = createImageLightboxTransition();
  private readonly motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

  private readonly viewer = viewChild.required<ElementRef<HTMLElement>>("viewer");
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>("stage");
  private readonly closeButton = viewChild.required<ElementRef<HTMLElement>>("closeButton");
  private readonly slide = viewChild<ElementRef<HTMLDivElement>>("slide");
  private readonly image = viewChild<ElementRef<HTMLImageElement>>("image");
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>("video");

  protected readonly state = this.gallery.state;
  protected readonly scale = signal(1);
  protected readonly zoomable = signal(false);
  protected readonly downloading = signal(false);
  protected readonly original = signal({ pending: false, url: "" });
  protected readonly documentView = lazyComponent(() =>
    import("../content-views/file-preview-document").then((module) => module.FilePreviewDocument),
  );
  protected readonly icons = { chevronLeft, chevronRight, close, download: downloadIcon, launch };

  /** The same object until something changes that needs another picture or player. */
  private readonly source = computed(() => this.item(), {
    equal: (previous, next) =>
      SOURCE_FIELDS.every((field) => Object.is(previous[field], next[field])),
  });
  protected readonly kind = computed(() => this.item().kind ?? "image");
  protected readonly filePreview = computed(() => this.item().gallery?.filePreview);
  protected readonly current = computed(() => this.state().current ?? this.filePreview()?.initial);
  protected readonly file = computed(() => this.current()?.document);
  protected readonly hasGallery = computed(() => this.state().count > 1);
  protected readonly imageGallery = computed(() => this.kind() === "image" && !this.filePreview());
  protected readonly title = computed(() => {
    const { gallery, title } = this.item();
    const shown = gallery ? (this.current()?.title ?? title) : title;
    return shown.trim() || this.i18n.t("chat.imageLightbox.untitled");
  });
  protected readonly label = computed(() => {
    const title = this.title();
    if (this.file()) {
      return title;
    }
    return this.kind() === "video"
      ? this.i18n.t("chat.mediaPlayer.videoPreview", { title })
      : this.i18n.t("chat.imageLightbox.label", { title });
  });
  protected readonly closeLabel = computed(() => {
    if (this.file()) {
      return "common.close";
    }
    return this.kind() === "video"
      ? "chat.mediaPlayer.closeVideoPreview"
      : "chat.imageLightbox.close";
  });
  protected readonly imageDescription = computed(() =>
    this.item().gallery ? "" : this.description(),
  );
  protected readonly width = computed(() => imageWidth(this.current()));
  protected readonly plainText = computed(() => /\.(?:txt|log)$/iu.test(this.title()));
  protected readonly documentInputs = computed(() => ({
    path: this.title(),
    content: this.file()?.contents ?? "",
    message: this.file()?.message,
    wrap: this.plainText() ? "small-screens" : "never",
  }));
  protected readonly downloadable = computed(() => {
    const type = this.current()?.mimeType;
    return (
      this.kind() === "image" &&
      !this.file() &&
      (type === undefined || lightboxImageDownloadKind(type) !== null)
    );
  });
  protected readonly externalUrl = computed(() =>
    externalLightboxImageUrl(this.current() ?? this.item()),
  );
  protected readonly percent = computed(() => Math.round(this.scale() * 100));
  protected readonly maxScale = MAX_SCALE;
  protected readonly descriptionId = `image-lightbox-description-${(instances += 1)}`;

  private gestures: StageGestures | undefined;
  private panZoom:
    { image: HTMLImageElement; control: PanzoomObject; stop: () => void } | undefined;
  private shownSource: ImageLightboxItem | undefined;
  private shownSelection: LightboxSelection | undefined;
  private shownUrl: string | undefined;
  private originalRequest = 0;
  private originalBlobUrl = "";
  private destroyed = false;

  constructor() {
    effect(() => {
      const source = this.source();
      untracked(() => this.reset(source));
    });
    afterNextRender(() => this.connect());
    afterRenderEffect(() => {
      const source = this.source();
      const selection = this.state();
      const video = this.video()?.nativeElement;
      untracked(() => this.present(source, selection, video));
    });
    effect(() => {
      if (this.file()) {
        this.documentView.load();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.crossfade.clear();
      this.gestures?.dispose();
      this.releasePanZoom();
      this.originalRequest += 1;
      this.revokeOriginal();
    });
  }

  protected readonly initialFocus = () => this.closeButton().nativeElement;

  protected cancel(event: Event): void {
    if (!exitVideoFullscreen(this.video()?.nativeElement, event)) {
      this.close();
    }
  }

  protected close(): void {
    this.gallery.stopPlayer();
    this.closeRequest.emit();
  }

  protected async navigate(delta: number, offset = 0): Promise<void> {
    const { gallery, crossfade } = this;
    if (!gallery.canMove(delta)) {
      this.gestures?.settle(offset);
      return;
    }
    const frame = crossfade.capture(this.image()?.nativeElement, this.reducedMotion());
    this.video()?.nativeElement.pause();
    const changed = await gallery.move(delta);
    if (!this.destroyed) {
      await new Promise<void>((resolve) => {
        afterNextRender(resolve, { injector: this.injector });
      });
    }
    if (this.destroyed || !crossfade.isCurrent(frame)) {
      return;
    }
    if (changed && this.kind() !== "video") {
      crossfade.show(frame, this.slide()?.nativeElement, this.reducedMotion());
      this.gestures?.settle(0);
      return;
    }
    const width = this.stage().nativeElement.clientWidth;
    this.gestures?.settle(changed ? delta * this.gestures.direction * width : offset);
  }

  protected imageLoaded(event: Event): void {
    const image = event.currentTarget;
    if (image instanceof HTMLImageElement) {
      this.usePanZoom(image);
    }
  }

  protected imageFailed(event: Event): void {
    if (event.currentTarget !== this.image()?.nativeElement) {
      return;
    }
    this.releasePanZoom();
    this.gallery.imageUnavailable(this.i18n.t("chat.attachments.previewUnavailable"));
  }

  protected videoReady(): void {
    this.gallery.updateVideoStatus("ready");
  }

  protected videoFailed(): void {
    this.gallery.updateVideoStatus("unavailable");
  }

  protected retryVideo(): void {
    this.gallery.retryVideo();
  }

  protected retryDisplayImage(): void {
    this.gallery.retryDisplayImage();
  }

  protected zoomIn(): void {
    this.panZoom?.control.zoomIn();
  }

  protected zoomOut(): void {
    this.panZoom?.control.zoomOut();
  }

  protected resetZoom(): void {
    this.panZoom?.control.reset({ animate: false });
  }

  protected toggleZoom(event: MouseEvent): void {
    if (!this.panZoom || this.gestures?.suppressDoubleClick) {
      return;
    }
    event.preventDefault();
    if (this.scale() > 1) {
      this.resetZoom();
    } else {
      this.panZoom.control.zoomToPoint(DOUBLE_TAP_SCALE, event);
    }
  }

  protected async download(): Promise<void> {
    if (this.downloading()) {
      return;
    }
    const item = this.gallery.peek().current ?? this.item();
    const title = this.item().gallery ? item.title : this.item().title;
    this.downloading.set(true);
    try {
      await downloadLightboxImage(item.originalSrc || item.src, title, item.readOriginalBlob);
    } catch {
      if (!this.destroyed) {
        showToast({
          severity: "error",
          message: this.i18n.t("chat.imageLightbox.downloadFailed"),
        });
      }
    } finally {
      this.downloading.set(false);
    }
  }

  private connect(): void {
    const stage = this.stage().nativeElement;
    this.gestures = new StageGestures({
      stage,
      slide: () => this.slide()?.nativeElement,
      enlarged: () => this.scale() > 1,
      reducedMotion: () => this.reducedMotion(),
      canSwipe: (event) => {
        const { count, busy } = this.gallery.peek();
        return (
          count > 1 &&
          !busy &&
          this.scale() <= 1 &&
          !this.scrollsSideways(event) &&
          (this.kind() !== "video" || canSwipeVideo(this.video()?.nativeElement, event))
        );
      },
      captureSwipe: () => !this.file() && this.kind() !== "video",
      canMove: this.gallery.canMove,
      swiped: (delta, offset) => void this.navigate(delta, offset),
      backdropClicked: () => this.close(),
    });
    const stops = [
      // Before the dialog, which would close on Escape while a video fills the screen.
      listen(this.host, "keydown", (event) => this.handleKey(event), true),
      listen(stage, "wheel", (event) => this.handleWheel(event), { passive: false }),
      this.motion
        ? listen(this.motion, "change", (event) => this.motionChanged(event.matches))
        : undefined,
    ];
    this.injector.get(DestroyRef).onDestroy(() => stops.forEach((stop) => stop?.()));
  }

  private reset(source: ImageLightboxItem): void {
    this.crossfade.clear();
    this.gestures?.cancelSwipe();
    this.releasePanZoom();
    this.gallery.reset(source.gallery, { ...source, kind: source.kind ?? "image" });
  }

  /** After the picture or player of this selection is in the page. */
  private present(
    source: ImageLightboxItem,
    selection: LightboxSelection,
    video: HTMLVideoElement | undefined,
  ): void {
    const previous = this.shownSelection;
    const sourceChanged = this.shownSource !== source;
    const itemChanged = sourceChanged || previous?.index !== selection.index;
    this.shownSource = source;
    this.shownSelection = selection;
    if (itemChanged && !sourceChanged) {
      this.releasePanZoom();
    }
    this.gallery.connectPlayer(video);
    const item = this.gallery.peek().current;
    if (
      source.gallery?.filePreview &&
      !sourceChanged &&
      previous?.current &&
      previous.current !== item &&
      !this.host.contains(document.activeElement)
    ) {
      this.initialFocus().focus({ preventScroll: true });
    }
    const url = item?.connectVideo ? (video?.getAttribute("src") ?? "") : (item?.src ?? source.src);
    if (!itemChanged && this.shownUrl === url) {
      return;
    }
    this.shownUrl = url;
    void this.resolveOriginal(this.videoOriginal(item, url));
    const image = this.image()?.nativeElement;
    if (image?.complete && image.naturalWidth > 0) {
      this.usePanZoom(image);
    }
  }

  private videoOriginal(item: ImageLightboxItem | undefined, url: string): string {
    if (item?.kind !== "video" || item.loadDisplayImage) {
      return "";
    }
    return item.connectVideo ? url : item.originalSrc || item.src;
  }

  private async resolveOriginal(source: string): Promise<void> {
    const request = (this.originalRequest += 1);
    const isCurrent = () => !this.destroyed && request === this.originalRequest;
    this.revokeOriginal();
    this.original.set({ pending: source !== "", url: "" });
    const resolved = await resolveLightboxOriginalUrl(source.trim(), isCurrent).catch(() => null);
    if (isCurrent()) {
      this.originalBlobUrl = resolved?.blobUrl ?? "";
      this.original.set({ pending: false, url: resolved?.url ?? "" });
    } else if (resolved?.blobUrl) {
      URL.revokeObjectURL(resolved.blobUrl);
    }
  }

  private revokeOriginal(): void {
    if (this.originalBlobUrl) {
      URL.revokeObjectURL(this.originalBlobUrl);
      this.originalBlobUrl = "";
    }
  }

  private usePanZoom(image: HTMLImageElement): void {
    if (
      this.destroyed ||
      !image.isConnected ||
      image !== this.image()?.nativeElement ||
      image === this.panZoom?.image
    ) {
      return;
    }
    this.releasePanZoom();
    const control = Panzoom(image, {
      duration: this.reducedMotion() ? 0 : ZOOM_DURATION_MS,
      maxScale: MAX_SCALE,
      minScale: 1,
      panOnlyWhenZoomed: true,
    });
    const stop = listen(image, "panzoomchange", (event: Event) => {
      const detail: unknown = event instanceof CustomEvent ? event.detail : null;
      if (
        typeof detail === "object" &&
        detail !== null &&
        "scale" in detail &&
        typeof detail.scale === "number"
      ) {
        this.scale.set(detail.scale);
      }
    });
    this.panZoom = { image, control, stop };
    this.zoomable.set(true);
  }

  private releasePanZoom(): void {
    if (this.panZoom) {
      const { image, control, stop } = this.panZoom;
      stop();
      control.destroy();
      control.resetStyle();
      image.style.removeProperty("transform");
      image.style.removeProperty("transition");
    }
    this.panZoom = undefined;
    this.zoomable.set(false);
    this.scale.set(1);
  }

  private handleWheel(event: WheelEvent): void {
    if (this.panZoom) {
      event.preventDefault();
      this.panZoom.control.zoomWithWheel(event);
    }
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.key === "Escape" && exitVideoFullscreen(this.video()?.nativeElement, event)) {
      return;
    }
    if (panImageWithKeyboard(event, this.panZoom?.control)) {
      return;
    }
    const modified = event.altKey || event.ctrlKey || event.metaKey;
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    if (horizontal && !modified && !event.shiftKey && this.hasGallery()) {
      // The arrow keys seek in the native player.
      const player = event.composedPath().some((target) => target instanceof HTMLVideoElement);
      if (!player && !this.scrollsSideways(event)) {
        event.preventDefault();
        event.stopPropagation();
        const direction = this.gestures?.direction ?? 1;
        void this.navigate((event.key === "ArrowRight" ? 1 : -1) * direction);
        return;
      }
    }
    const zoom = this.zoomKey(event.key);
    if (this.panZoom && zoom && !modified) {
      event.preventDefault();
      zoom();
      return;
    }
    // A document has links of its own, which the dialog keeps the focus in.
    if (!this.file()) {
      trapTab(event, this.viewer().nativeElement);
    }
  }

  private zoomKey(key: string): (() => void) | undefined {
    switch (key) {
      case "+":
      case "=":
        return () => this.zoomIn();
      case "-":
        return () => this.zoomOut();
      case "0":
        return () => this.resetZoom();
      default:
        return undefined;
    }
  }

  private scrollsSideways(event: Event): boolean {
    const block =
      this.file() && event.target instanceof Element
        ? event.target.closest(".code-content, .sidebar-markdown pre, .sidebar-markdown table")
        : null;
    return block !== null && block.scrollWidth > block.clientWidth;
  }

  private motionChanged(reduced: boolean): void {
    this.panZoom?.control.setOptions({ duration: reduced ? 0 : ZOOM_DURATION_MS });
    if (reduced) {
      this.crossfade.clear();
      this.gestures?.stopAnimation();
    }
  }

  private reducedMotion(): boolean {
    return this.motion?.matches ?? false;
  }
}
