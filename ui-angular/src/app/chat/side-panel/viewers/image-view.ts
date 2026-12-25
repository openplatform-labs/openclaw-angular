import { computed, DestroyRef, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { readBlobAsDataUrl } from "@ui/lib/blob-data-url.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { convertImageBlobToPng, copyImageToClipboard } from "@ui/lib/image-clipboard.ts";
import type {
  FileSidebarContent,
  ImageSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { isAbsolutePath } from "@ui/pages/new-session/path.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { createTimeout } from "../../../core/adapters/timers";

export type ImageCopyAction = "image" | "path" | "relative";

export type ImageViewSource = {
  content: ImageSidebarContent;
  /** False while the panel is hidden: a slow conversion must not open an image then. */
  active?: boolean;
  onOpenImage?: ((item: ImageLightboxItem) => void) | null;
  /** The person used the image, so a preview tab stays open. */
  onUse?: () => void;
};

export type ImageView = {
  readonly feedback: Signal<"copied" | "failed" | null>;
  /** The image could not be decoded. */
  readonly failed: Signal<boolean>;
  /** Only for a file inside a workspace. */
  readonly relativePath: Signal<string | undefined>;
  copy(action: ImageCopyAction): Promise<void>;
  /** Opens the large view. An SVG file is opened as a PNG image. */
  expand(): Promise<void>;
  imageSettled(loaded: boolean): void;
  keydown(event: KeyboardEvent): void;
};

/** An SVG file as an image. An `img` element runs no script of it and loads nothing for it. */
export function svgFileImage(file: FileSidebarContent, text: string): ImageSidebarContent {
  return {
    kind: "image",
    title: file.name,
    mimeType: "image/svg+xml",
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`,
    file: file.download
      ? {
          path: file.path,
          absolutePath: file.absolutePath,
          root: file.root ?? undefined,
          artifactId: file.artifactId,
          download: file.download,
        }
      : undefined,
  };
}

export function createImageView(
  source: () => ImageViewSource,
  options?: AdapterOptions,
): ImageView {
  const injector = adapterInjector(createImageView, options);
  const destroyRef = injector.get(DestroyRef);
  const identity = computed(
    () => {
      const { src, file } = source().content;
      return { src, path: file?.path, artifactId: file?.artifactId };
    },
    { equal: sameScope },
  );
  const feedback = signal<"copied" | "failed" | null>(null);
  const failed = linkedSignal({ source: identity, computation: () => false });
  const reset = createTimeout(() => feedback.set(null), 0, { injector });
  const relativePath = computed(() => {
    const { file } = source().content;
    return file?.root && file.path && !isAbsolutePath(file.path) ? file.path : undefined;
  });
  const guard = () => {
    const admitted = untracked(identity);
    return () => !destroyRef.destroyed && untracked(identity) === admitted;
  };

  const readImage = async (src: string) => {
    const blob = await (await fetch(src)).blob();
    if (destroyRef.destroyed) {
      throw new Error("Image view closed");
    }
    return blob;
  };

  const copy = async (action: ImageCopyAction) => {
    const { content, onUse } = untracked(source);
    const isCurrent = guard();
    onUse?.();
    let copied = false;
    try {
      if (action === "image") {
        await copyImageToClipboard(() => readImage(content.src));
        copied = true;
      } else {
        const path =
          action === "relative"
            ? untracked(relativePath)
            : (content.file?.absolutePath ?? content.file?.path);
        copied = path ? await copyToClipboard(path, isCurrent) : false;
      }
    } catch {
      copied = false;
    }
    if (isCurrent()) {
      feedback.set(copied ? "copied" : "failed");
      reset.schedule(copied ? 1500 : 2400);
    }
  };

  return {
    feedback: feedback.asReadonly(),
    failed: failed.asReadonly(),
    relativePath,
    copy,
    async expand() {
      const { content, onOpenImage, onUse } = untracked(source);
      if (!onOpenImage) {
        return;
      }
      const isCurrent = guard();
      onUse?.();
      failed.set(false);
      try {
        const src =
          content.mimeType === "image/svg+xml"
            ? await readBlobAsDataUrl(
                await convertImageBlobToPng(await readImage(content.src)),
                "Image could not be decoded",
              )
            : content.src;
        const current = untracked(source);
        if (isCurrent() && current.active !== false) {
          current.onOpenImage?.({ src, title: content.title });
        }
      } catch {
        if (isCurrent()) {
          failed.set(true);
        }
      }
    },
    imageSettled: (loaded) => failed.set(!loaded),
    keydown(event) {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        event.stopPropagation();
        void copy("image");
      }
    },
  };
}
