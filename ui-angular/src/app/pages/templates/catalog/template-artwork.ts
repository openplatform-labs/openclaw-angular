import { computed, effect, linkedSignal, type Signal } from "@angular/core";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.js";

const ARTWORK_REVEAL_BUDGET_MS = 500;
const CATALOG_AVATAR_INKS = ["#b0635b", "#896da4", "#458378", "#9c6f3e", "#63805c", "#6078aa"];
const AVATAR_PIXELS = 128;

/**
 * Attributes of every image a catalog names. The address comes from a publisher: the request must
 * not carry the page address, and only a CORS image can become the avatar of a new agent.
 */
export const TEMPLATE_ARTWORK_ATTRIBUTES = {
  crossOrigin: "anonymous",
  referrerPolicy: "no-referrer",
} as const;

/** Resolves when all images are decoded or failed, and after 500 ms at the latest. */
export async function preloadTemplateArtwork(urls: readonly string[]): Promise<void> {
  if (urls.length === 0) {
    return;
  }
  let budget: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(
      urls.map((src) => {
        const image = new Image();
        image.crossOrigin = TEMPLATE_ARTWORK_ATTRIBUTES.crossOrigin;
        image.referrerPolicy = TEMPLATE_ARTWORK_ATTRIBUTES.referrerPolicy;
        image.src = src;
        return image.decode().catch(() => undefined);
      }),
    ),
    new Promise((resolve) => {
      budget = setTimeout(resolve, ARTWORK_REVEAL_BUDGET_MS);
    }),
  ]);
  clearTimeout(budget);
}

const mountedArtwork = new Map<string, Set<HTMLImageElement>>();

/** Offers an image on screen as the avatar of an agent added from its template. */
export function retainMountedArtwork(src: string, image: HTMLImageElement): () => void {
  const images = mountedArtwork.get(src) ?? new Set();
  mountedArtwork.set(src, images.add(image));
  return () => {
    images.delete(image);
    if (images.size === 0 && mountedArtwork.get(src) === images) {
      mountedArtwork.delete(src);
    }
  };
}

/** The loaded artwork as a square PNG data URL. Undefined when no loaded image can be read. */
export function templateArtworkAvatar(src: string | undefined): string | undefined {
  const image = [...((src && mountedArtwork.get(src)) || [])].find(
    (candidate) => candidate.complete && candidate.naturalWidth > 0,
  );
  const side = image ? Math.min(image.naturalWidth, image.naturalHeight) : 0;
  if (!image || side === 0) {
    return undefined;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_PIXELS;
    canvas.height = AVATAR_PIXELS;
    const context = canvas.getContext("2d");
    if (!context) {
      return undefined;
    }
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR_PIXELS,
      AVATAR_PIXELS,
    );
    return canvas.toDataURL("image/png");
  } catch {
    // The image host did not allow reading its pixels.
    return undefined;
  }
}

/** Colour of the "blobster" icon shown without artwork. Undefined: the colour of the text. */
export function templateArtworkInk(packageName: string | undefined): string | undefined {
  return packageName
    ? CATALOG_AVATAR_INKS[fnv1aUtf16(packageName) % CATALOG_AVATAR_INKS.length]
    : undefined;
}

export type TemplateArtworkImage = {
  /** Undefined: show the fallback icon in the colour of templateArtworkInk(). */
  readonly url: Signal<string | undefined>;
  /** For the error event of the image that showed `src`. */
  fail(this: void, src: string): void;
};

/** One artwork on screen. `image` is the element that shows `url`. Needs an injection context. */
export function createTemplateArtwork(options: {
  src: () => string | undefined;
  image: () => HTMLImageElement | undefined;
}): TemplateArtworkImage {
  const failed = linkedSignal<string | undefined, boolean>({
    source: options.src,
    computation: () => false,
  });
  const url = computed(() => (failed() ? undefined : options.src()) || undefined);
  effect((onCleanup) => {
    const src = url();
    const image = options.image();
    if (src && image) {
      onCleanup(retainMountedArtwork(src, image));
    }
  });
  return {
    url,
    fail: (src) => {
      if (src === options.src()) {
        failed.set(true);
      }
    },
  };
}
