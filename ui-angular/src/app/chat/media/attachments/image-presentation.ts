import { computed, effect, inject, signal, untracked, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { isInlineImageSource } from "@ui/lib/chat/message-extract.ts";
import {
  chatImageDisplayKey,
  isChatThumbnail,
  type ChatRowDisplay,
} from "@ui/lib/chat/row-display-facts.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { payloads } from "@ui/pages/chat/attachment-payload-lifecycle.ts";
import { observeChatAttachmentViewport } from "@ui/pages/chat/components/chat-attachment-viewport.ts";
import {
  resolveChatImagePreviewSize,
  type ChatImagePreviewSize,
} from "@ui/pages/chat/components/chat-image-preview-size.ts";
import { chatImageRenditionWidth } from "@ui/pages/chat/components/chat-image-rendition.ts";
import {
  isManagedOutgoingMediaSource,
  reportAssistantImageFailure,
  resolveAssistantAttachmentAvailability,
  retainAssistantImage,
  retryAssistantAttachmentAvailability,
  takeRetainedAssistantImage,
} from "@ui/pages/chat/components/chat-message-attachment-availability.ts";
import {
  managedImageInlineVariant,
  readCachedManagedImageUrl,
  resolveManagedImageResource,
} from "@ui/pages/chat/components/chat-message-image-loading.ts";
import {
  buildAssistantAttachmentUrl,
  isCanonicalInboundMediaSource,
  isLocalAssistantAttachmentSource,
} from "@ui/pages/chat/components/chat-message-local-media.ts";
import {
  observeChatMediaResourceSubscriber,
  readManagedImageBlob,
  releaseChatMediaResourceOwner,
  type ImageBlock,
  type ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import type { ObserveElement } from "./attachment-admission";
import { ChatRowDisplayDirective } from "./row-display";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

/** What can be done about a picture that does not show. */
export type ImageStatusActions = {
  readonly path?: string;
  readonly onAllow?: () => void;
  readonly onRetry?: () => void;
};

export type ImagePresentation = {
  readonly image: ImageBlock;
  /** Another one belongs to another picture. Undefined once the presentation has ended. */
  readonly key: symbol | undefined;
  /** From the gateway's own store, with a grant that ends. */
  readonly managed: boolean;
  readonly originalUnavailable?: boolean;
  readonly previewUnavailable?: boolean;
  readonly previewUrl?: string;
  readonly previewBlob?: Blob;
  readonly previewSize: ChatImagePreviewSize;
  /** Undefined while the picture shows. */
  readonly state?: "loading" | "unavailable";
  readonly actions?: ImageStatusActions;
  readonly reason?: string;
};

export type MessageImageSource = {
  image(): ImageBlock;
  options(): ImageRenderOptions | undefined;
};

export interface ImagePresenter {
  readonly model: Signal<ImagePresentation>;
  readonly observeFrame: ObserveElement;
  /** Loads the picture now, because it is near the viewport or has the focus. */
  admit(): void;
  readonly previewWidth: 480 | 960;
  /** The one `<img>` of the picture. It moves along, so that a loaded picture never loads twice. */
  renderPreviewElement(image: ImageBlock, url: string, title: string): HTMLImageElement;
}

const IMAGE_HANDOFF_IDLE_MS = 30_000;

type RetainedInlineImage = {
  status: "retaining";
  previewUrl: string;
  previewBlob?: Blob;
  controller?: AbortController;
  timeout?: ReturnType<typeof setTimeout>;
};

function updateImagePreview(
  element: HTMLImageElement,
  url: string,
  title: string,
  dimensions: Pick<ImageBlock, "width" | "height">,
  retaining: boolean,
): void {
  const attribute = (name: string, value: string | number | undefined) => {
    if (value === undefined) {
      element.removeAttribute(name);
    } else if (element.getAttribute(name) !== String(value)) {
      element.setAttribute(name, String(value));
    }
  };
  attribute("alt", title);
  attribute("loading", isInlineImageSource(url) || retaining ? "eager" : "lazy");
  attribute(
    "srcset",
    url.includes("&variant=thumbnail&width=")
      ? `${url.replace(/&width=\d+/u, "&width=480")} 1x, ${url.replace(/&width=\d+/u, "&width=960")} 2x`
      : undefined,
  );
  attribute("width", dimensions.width);
  attribute("height", dimensions.height);
  attribute("src", url);
}

/**
 * One picture of a message from its first pixel to its replacement: the saved thumbnail, the local
 * picture of a message that was just sent, the smaller picture of the gateway, and each failure.
 * The media stores are asked while `model` is computed, so its state lives beside it.
 */
export function createImagePresenter(
  source: MessageImageSource,
  display: () => ChatRowDisplay | undefined,
): ImagePresenter & {
  /** The transcript leaves the page. A picture that is still on its way there is given up. */
  retireHandoff(): void;
  dispose(): void;
} {
  let active = true;
  let loadedBlob: Blob | undefined;
  let inlineBlob: Blob | undefined;
  let thumbnail: { blob: Blob; url: string; scope: string } | undefined;
  let currentImage: ImageBlock | undefined;
  let currentOptions: ImageRenderOptions | undefined;
  let loadedElement: HTMLImageElement | undefined;
  let previewElement: HTMLImageElement | undefined;
  let previewEvents: { element: HTMLImageElement; stop(): void } | undefined;
  let managed = false;
  let imageKey = Symbol("image-presentation");
  let frameSize: ChatImagePreviewSize | undefined;
  let retainedImage:
    | RetainedInlineImage
    | { status: "downloaded"; previewUrl: string }
    | { status: "unavailable" }
    | undefined;
  let admitted = false;
  let stopObserving: (() => void) | undefined;
  let computing = false;

  const revision = signal(0);
  const previewWidth = chatImageRenditionWidth("inline");
  const displayKey = (image: ImageBlock) => chatImageDisplayKey(image, previewWidth);

  const stopWatching = () => {
    stopObserving?.();
    stopObserving = undefined;
  };
  const refreshImage = () => {
    if (!active || !currentImage) {
      return;
    }
    if (computing) {
      queueMicrotask(refreshImage);
    } else {
      revision.update((value) => value + 1);
    }
  };
  const admit = () => {
    if (active && !admitted) {
      admitted = true;
      stopWatching();
      refreshImage();
    }
  };
  const observeFrame: ObserveElement = (element) => {
    stopWatching();
    if (!element || !active || admitted || isInlineImageSource(currentImage?.url)) {
      return;
    }
    const presentationKey = imageKey;
    stopObserving = observeChatAttachmentViewport(element, () => {
      if (presentationKey === imageKey) {
        admit();
      }
    });
  };
  const subscribedOptions = (options: ImageRenderOptions | undefined): ImageRenderOptions => ({
    ...options,
    onMediaChange: refreshImage,
  });

  const releaseRetainedImage = () => {
    const retained = retainedImage;
    retainedImage = undefined;
    if (retained?.status === "retaining") {
      clearTimeout(retained.timeout);
      retained.controller?.abort();
    } else if (retained?.status === "downloaded") {
      URL.revokeObjectURL(retained.previewUrl);
      loadedBlob = undefined;
    }
  };
  const failImage = () => {
    releaseRetainedImage();
    loadedElement = undefined;
    if (currentImage?.url && isLocalAssistantAttachmentSource(currentImage.url)) {
      reportAssistantImageFailure(currentImage.url, subscribedOptions(currentOptions));
    } else {
      retainedImage = { status: "unavailable" };
    }
    refreshImage();
  };

  /** Saves the size and the small picture of this row for the next visit. */
  const recordDisplay = (
    element: HTMLImageElement,
    image: ImageBlock,
    key: string,
    row: ChatRowDisplay,
  ) => {
    const canRetain = managedImageInlineVariant(image) === "thumbnail";
    const record = (bytes = loadedBlob) => {
      const { naturalWidth: width, naturalHeight: height } = element;
      if (width <= 0 || height <= 0) {
        return;
      }
      const previous = row.read()?.facts?.images?.[key];
      const blob = canRetain && isChatThumbnail(bytes) ? bytes : previous?.thumbnail;
      if (previous?.width !== width || previous.height !== height || previous.thumbnail !== blob) {
        row.write({
          images: {
            ...row.read()?.facts?.images,
            [key]: { width, height, rendition: previewWidth, thumbnail: blob },
          },
        });
      }
    };
    record();
    const loaded =
      !loadedBlob && image.url && isCanonicalInboundMediaSource(image.url) && canRetain
        ? new URL(element.currentSrc || element.src, location.origin)
        : undefined;
    if (loaded?.origin === location.origin && loaded.searchParams.get("variant") === "thumbnail") {
      void fetch(loaded.href, {
        cache: "only-if-cached",
        mode: "same-origin",
        credentials: "same-origin",
      })
        .then((response) => (response.ok ? response.blob() : undefined))
        .then((bytes) => {
          if (
            bytes &&
            active &&
            previewElement === element &&
            currentImage &&
            displayKey(currentImage) === key
          ) {
            record(bytes);
          }
        })
        .catch(() => undefined);
    }
  };

  const settled = (event: Event) => {
    const element = previewElement;
    if (!active || event.currentTarget !== element || !element?.isConnected) {
      return;
    }
    loadedElement = event.type === "load" ? element : undefined;
    const image = currentImage;
    const key = image && displayKey(image);
    const row = untracked(display);
    if (event.type === "error" && thumbnail && element.getAttribute("src") === thumbnail.url) {
      const saved = key ? row?.read()?.facts?.images?.[key] : undefined;
      if (saved && row && key) {
        const { thumbnail: _thumbnail, ...dimensions } = saved;
        row.write({ images: { ...row.read()?.facts?.images, [key]: dimensions } });
      }
      URL.revokeObjectURL(thumbnail.url);
      thumbnail = undefined;
      previewElement = undefined;
      refreshImage();
      return;
    }
    if (event.type === "error" && !managed && image?.url && !isInlineImageSource(image.url)) {
      failImage();
    }
    if (loadedElement && image && key && row) {
      recordDisplay(loadedElement, image, key, row);
    }
    if (loadedElement) {
      refreshImage();
    }
  };

  const downloadThumbnail = async (retained: RetainedInlineImage, url: string) => {
    const controller = new AbortController();
    retained.controller = controller;
    const resetTimeout = () => {
      clearTimeout(retained.timeout);
      retained.timeout = setTimeout(failImage, IMAGE_HANDOFF_IDLE_MS);
    };
    resetTimeout();
    try {
      const response = await fetch(url, {
        mode: "same-origin",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      if (retainedImage !== retained) {
        return;
      }
      if (!response.ok || !response.body) {
        failImage();
        return;
      }
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (retainedImage !== retained) {
          return;
        }
        if (done) {
          clearTimeout(retained.timeout);
          loadedElement = undefined;
          loadedBlob = new Blob(chunks, { type: response.headers.get("content-type") ?? "" });
          retainedImage = { status: "downloaded", previewUrl: URL.createObjectURL(loadedBlob) };
          refreshImage();
          return;
        }
        if (value.byteLength) {
          chunks.push(value);
          resetTimeout();
        }
      }
    } catch {
      if (retainedImage === retained) {
        failImage();
      }
    }
  };

  const showManagedImage = (
    image: ImageBlock,
    options: ImageRenderOptions | undefined,
    url = image.url,
    retry = false,
  ) => {
    const variant = managedImageInlineVariant(image);
    const resource = resolveManagedImageResource(
      url,
      options,
      image.artifactId,
      variant,
      retry,
      previewWidth,
    );
    loadedBlob = readManagedImageBlob(resource.cacheKey);
    return resource.value === null
      ? { reason: t("chat.imageLightbox.loadFailed"), previewUnavailable: variant === "thumbnail" }
      : { previewUrl: resource.value };
  };

  /** Another picture takes the place, or the sent one replaces the local one. */
  const adoptImage = (image: ImageBlock, options: ImageRenderOptions | undefined) => {
    const previous = currentImage;
    managed = image.url === undefined || isManagedOutgoingMediaSource(image.url);
    loadedBlob = undefined;
    releaseRetainedImage();
    retainedImage =
      image.factIndex !== undefined &&
      previous &&
      isInlineImageSource(previous.url) &&
      previous.artifactId === image.artifactId &&
      image.url !== undefined &&
      isCanonicalInboundMediaSource(image.url) &&
      loadedElement?.getAttribute("src") === previous.url &&
      loadedElement.naturalWidth > 0
        ? { status: "retaining", previewUrl: previous.url, previewBlob: inlineBlob }
        : undefined;
    inlineBlob = image.url?.startsWith("blob:")
      ? Array.from(payloads.values()).find((item) => item.previewUrl === image.url)?.blob
      : undefined;
    const inlineReplacement =
      options?.localSubmission &&
      previous &&
      isInlineImageSource(previous.url) &&
      isInlineImageSource(image.url);
    if (!retainedImage && !inlineReplacement) {
      loadedElement = undefined;
      previewElement = undefined;
      admitted = false;
      imageKey = Symbol("image-presentation");
      frameSize = undefined;
    }
    releaseChatMediaResourceOwner(refreshImage);
  };

  const readSavedThumbnail = (
    image: ImageBlock,
    options: ImageRenderOptions | undefined,
  ): string | undefined => {
    const key = displayKey(image);
    const row = display()?.read();
    const saved = key ? row?.facts?.images?.[key]?.thumbnail : undefined;
    if (
      !active ||
      !row ||
      !saved ||
      !(thumbnail || !previewElement || options?.mediaReadAllowed === false)
    ) {
      return undefined;
    }
    if (thumbnail?.blob !== saved || thumbnail.scope !== row.scope) {
      if (thumbnail) {
        URL.revokeObjectURL(thumbnail.url);
      }
      thumbnail = { blob: saved, url: URL.createObjectURL(saved), scope: row.scope };
    }
    return thumbnail.url;
  };

  /** A picture that is known already shows at once, without waiting for the viewport. */
  const admitKnownImage = (image: ImageBlock, options: ImageRenderOptions | undefined) => {
    if (managed) {
      admitted = Boolean(
        readCachedManagedImageUrl(
          image.url,
          options,
          image.artifactId,
          managedImageInlineVariant(image),
          previewWidth,
        ),
      );
    } else if (image.url && !loadedElement) {
      loadedElement = takeRetainedAssistantImage(image.url, options);
      previewElement = loadedElement;
      admitted = Boolean(loadedElement);
    }
  };

  type View = Omit<ImagePresentation, "image" | "key" | "managed" | "previewSize" | "state">;

  const readPresentation = (image: ImageBlock, options: ImageRenderOptions | undefined): View => {
    if (currentImage?.url !== image.url || currentImage?.artifactId !== image.artifactId) {
      adoptImage(image, options);
    }
    currentImage = image;
    currentOptions = options;
    const savedUrl = readSavedThumbnail(image, options);
    if (
      savedUrl ||
      !active ||
      (options?.mediaReadAllowed === false && !isInlineImageSource(image.url))
    ) {
      releaseRetainedImage();
      releaseChatMediaResourceOwner(refreshImage);
      return savedUrl ? { previewUrl: savedUrl } : {};
    }
    if (!admitted) {
      admitKnownImage(image, options);
    }
    if (!admitted && !isInlineImageSource(image.url) && !retainedImage) {
      return {};
    }
    admitted = true;
    const subscription = subscribedOptions(options);
    if (isInlineImageSource(image.url)) {
      releaseChatMediaResourceOwner(refreshImage);
    } else {
      observeChatMediaResourceSubscriber(options?.mediaOwner, refreshImage);
    }
    return image.url === undefined
      ? showManagedImage(image, subscription)
      : readSource(image, image.url, options, subscription);
  };

  const readSource = (
    image: ImageBlock,
    url: string,
    options: ImageRenderOptions | undefined,
    subscription: ImageRenderOptions,
  ): View => {
    const availability = resolveAssistantAttachmentAvailability(url, subscription);
    const retained = retainedImage;
    const decodeFailed = retained?.status === "unavailable";
    const failure = availability.status === "unavailable" ? availability : undefined;
    const displayUrl =
      availability.status === "available"
        ? buildAssistantAttachmentUrl(
            url,
            options?.resourceBasePath,
            availability.mediaTicket,
            options,
            image.fileName,
            managed ? undefined : "thumbnail",
            previewWidth,
          )
        : availability.status === "checking" || failure?.unconfirmed
          ? retained?.status === "downloaded"
            ? retained.previewUrl
            : loadedElement?.getAttribute("src")
          : undefined;
    if (!displayUrl || decodeFailed) {
      loadedElement = undefined;
      previewElement = undefined;
      if (!decodeFailed) {
        releaseRetainedImage();
      }
      const retryAvailability = (allowImage = false) =>
        retryAssistantAttachmentAvailability(url, subscription, allowImage);
      const loadAgain = () => {
        releaseRetainedImage();
        refreshImage();
      };
      return {
        reason: failure?.reason ?? (decodeFailed ? t("chat.imageLightbox.loadFailed") : undefined),
        actions: {
          path: isLocalAssistantAttachmentSource(url) ? url : undefined,
          onAllow: !decodeFailed && failure?.canAllow ? () => retryAvailability(true) : undefined,
          onRetry: decodeFailed
            ? loadAgain
            : failure?.recoverable
              ? () => retryAvailability()
              : undefined,
        },
        originalUnavailable: Boolean(failure && !failure.unconfirmed),
      };
    }
    if (managed) {
      return showManagedImage(image, subscription, displayUrl);
    }
    if (
      retained?.status === "retaining" &&
      availability.status === "available" &&
      !retained.controller
    ) {
      void downloadThumbnail(retained, displayUrl);
    }
    return {
      previewUrl: retained?.previewUrl ?? displayUrl,
      previewBlob: retained?.status === "retaining" ? retained.previewBlob : loadedBlob,
    };
  };

  const knownImageSize = (image: ImageBlock) => {
    const key = image.width && image.height ? undefined : displayKey(image);
    return (key ? display()?.read()?.facts?.images?.[key] : undefined) ?? image;
  };

  const project = (image: ImageBlock, options: ImageRenderOptions | undefined) => {
    const view = readPresentation(image, options);
    const retry =
      view.reason !== undefined && managed && options?.mediaReadAllowed !== false
        ? () => {
            showManagedImage(image, subscribedOptions(currentOptions), image.url, true);
            refreshImage();
          }
        : undefined;
    const size = resolveChatImagePreviewSize(
      knownImageSize(image),
      view.previewUrl && loadedElement
        ? { width: loadedElement.naturalWidth, height: loadedElement.naturalHeight }
        : undefined,
    );
    const presentation: ImagePresentation = {
      image,
      managed,
      key: active ? imageKey : undefined,
      previewSize: isInlineImageSource(image.url) ? size : (frameSize ??= size),
      ...view,
      ...(view.previewUrl
        ? {}
        : {
            state: view.reason === undefined ? "loading" : "unavailable",
            actions: { onRetry: retry, ...view.actions },
          }),
    };
    return presentation;
  };

  const model = computed(() => {
    revision();
    const image = source.image();
    const options = source.options();
    computing = true;
    try {
      return project(image, options);
    } finally {
      computing = false;
    }
  });

  const renderPreviewElement = (image: ImageBlock, url: string, title: string) => {
    if (!previewElement) {
      previewElement = document.createElement("img");
      previewElement.className = "chat-message-image";
      previewElement.referrerPolicy = "no-referrer";
      previewElement.decoding = "async";
    }
    const element = previewElement;
    if (previewEvents?.element !== element) {
      previewEvents?.stop();
      const stops = [listen(element, "load", settled), listen(element, "error", settled)];
      previewEvents = { element, stop: () => stops.forEach((stop) => stop()) };
    }
    const changed = element.getAttribute("src") !== url;
    updateImagePreview(
      element,
      url,
      title,
      knownImageSize(image),
      retainedImage?.status === "retaining",
    );
    if (changed) {
      element.style.visibility = "";
      if (thumbnail?.url === url && typeof element.decode === "function") {
        // The surface keeps its place, and only the picture waits for its pixels.
        element.style.visibility = "hidden";
        const reveal = () => {
          if (element.getAttribute("src") === url) {
            element.style.visibility = "";
          }
        };
        void element.decode().then(reveal, reveal);
      }
    }
    return element;
  };

  return {
    model,
    observeFrame,
    admit,
    previewWidth,
    renderPreviewElement,
    retireHandoff: () => {
      if (
        retainedImage?.status !== "retaining" &&
        (retainedImage?.status !== "downloaded" || loadedElement)
      ) {
        return;
      }
      releaseRetainedImage();
      retainedImage = { status: "unavailable" };
      previewEvents?.stop();
      previewEvents = undefined;
      previewElement?.remove();
      previewElement = undefined;
      loadedElement = undefined;
      releaseChatMediaResourceOwner(refreshImage);
      queueMicrotask(refreshImage);
    },
    dispose: () => {
      if (!active) {
        return;
      }
      active = false;
      if (thumbnail) {
        URL.revokeObjectURL(thumbnail.url);
        thumbnail = undefined;
      }
      previewEvents?.stop();
      previewEvents = undefined;
      previewElement?.remove();
      if (loadedElement && currentImage?.url) {
        retainAssistantImage(
          currentImage.url,
          loadedElement,
          currentOptions,
          currentImage.fileName,
          previewWidth,
        );
      }
      previewElement = undefined;
      stopWatching();
      admitted = false;
      releaseRetainedImage();
      loadedElement = undefined;
      releaseChatMediaResourceOwner(refreshImage);
    },
  };
}

/**
 * The picture of one component, from the row display and the transcript around it. Another `scope`
 * starts anew, and there is no picture while it is null. Create it in an injection context.
 *
 * Port of createMessageImagePresentation in
 * ui/src/pages/chat/components/chat-message-images-solid.tsx.
 */
export function createMessageImagePresentation(
  source: MessageImageSource,
  scope: () => string | null = () => "",
): Signal<ImagePresenter | null> {
  const row = inject(ChatRowDisplayDirective, { optional: true });
  const transcript = inject(TranscriptRowContext, { optional: true });
  const key = computed(scope);
  const presenter = computed(() =>
    key() === null ? null : createImagePresenter(source, () => row?.appChatRowDisplay()),
  );
  effect((onCleanup) => {
    const current = presenter();
    if (current) {
      const stop = transcript?.onDisconnect(current.retireHandoff);
      onCleanup(() => {
        stop?.();
        current.dispose();
      });
    }
  });
  // A picture that is not on screen yet still needs its state.
  effect(() => void presenter()?.model());
  return presenter;
}
