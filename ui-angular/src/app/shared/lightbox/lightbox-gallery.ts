import { DestroyRef, inject, signal, type Signal } from "@angular/core";
import type {
  ImageLightboxGallery,
  ImageLightboxItem,
} from "@ui/components/image-lightbox.types.ts";

export type LightboxSelection = {
  readonly index: number;
  readonly count: number;
  readonly current: ImageLightboxItem | undefined;
  /** Another item is loading. */
  readonly busy: boolean;
  readonly failed: boolean;
  /** The sharper version of the current image is loading. */
  readonly upgrading: boolean;
  readonly upgradeFailed: boolean;
  readonly videoStatus: "preparing" | "ready" | "unavailable";
  readonly videoRetryable: boolean;
};

export type LightboxGallery = {
  readonly state: Signal<LightboxSelection>;
  peek(this: void): LightboxSelection;
  reset(this: void, gallery: ImageLightboxGallery | undefined, fallback: ImageLightboxItem): void;
  canMove(this: void, delta: number): boolean;
  /** Resolves to whether another item is shown now. */
  move(this: void, delta: number): Promise<boolean>;
  connectPlayer(this: void, video: HTMLVideoElement | undefined): void;
  updateVideoStatus(this: void, status: "ready" | "unavailable"): void;
  imageUnavailable(this: void, message: string): void;
  stopPlayer(this: void): void;
  retryVideo(this: void): void;
  retryDisplayImage(this: void): void;
};

const decodedImages = new WeakMap<ImageLightboxItem, HTMLImageElement>();

/** Keeps the decoded picture alive, so that showing the item does not flash. */
async function decodeImage(item: ImageLightboxItem | null): Promise<ImageLightboxItem | null> {
  if (!item || item.kind === "video") {
    return item;
  }
  const image = new Image();
  image.referrerPolicy = "no-referrer";
  image.src = item.src;
  try {
    await image.decode();
    decodedImages.set(item, image);
    return item;
  } catch {
    item.release?.();
    return null;
  }
}

function initialSelection(
  current?: ImageLightboxItem,
  gallery?: ImageLightboxGallery,
): LightboxSelection {
  return {
    index: gallery?.index ?? 0,
    count: gallery?.items.length ?? 0,
    current,
    busy: false,
    failed: false,
    upgrading: false,
    upgradeFailed: false,
    videoStatus: "preparing",
    videoRetryable: true,
  };
}

/**
 * Which item of a gallery is shown: loads the next one, keeps the neighbours, releases the others,
 * and connects the player of a video. Needs an injection context.
 */
export function createLightboxGallery(destroyRef = inject(DestroyRef)): LightboxGallery {
  let selection = initialSelection();
  const state = signal(selection);
  let video: HTMLVideoElement | undefined;
  let disconnectVideo: (() => void) | undefined;
  let gallery: ImageLightboxGallery | undefined;
  let images = new Map<number, Promise<ImageLightboxItem | null>>();

  const publish = (patch: Partial<LightboxSelection>) => {
    selection = { ...selection, ...patch };
    state.set(selection);
  };

  function reset(next: ImageLightboxGallery | undefined, fallback: ImageLightboxItem) {
    dispose();
    gallery = next;
    const initial = gallery?.filePreview?.initial ?? fallback;
    selection = initialSelection(initial, gallery);
    // The caller owns the item that it opened the viewer with.
    const preview = { ...initial, release: undefined };
    if (initial.loadDisplayImage) {
      void prepare(selection.index, initial.loadDisplayImage, preview);
    } else {
      images.set(selection.index, Promise.resolve(preview));
      publish({});
    }
    evictDistantImages();
  }

  function prepare(
    index: number,
    loader: () => Promise<ImageLightboxItem | null>,
    preview?: ImageLightboxItem,
  ) {
    if (preview) {
      publish({ upgrading: true, upgradeFailed: false });
    }
    const pending: Promise<ImageLightboxItem | null> = Promise.resolve()
      .then(() => (images.get(index) === pending ? loader() : null))
      .then(gallery?.filePreview ? undefined : decodeImage)
      .catch(() => null)
      .then((item) => {
        if (preview && images.get(index) === pending && selection.index === index) {
          publish({ upgrading: false, upgradeFailed: !item, ...(item ? { current: item } : {}) });
        }
        if (!item && !preview && images.get(index) === pending) {
          images.delete(index);
        }
        return item ?? preview ?? null;
      });
    images.set(index, pending);
    return pending;
  }

  function dispose() {
    stopPlayer();
    for (const image of images.values()) {
      void image.then((item) => item?.release?.());
    }
    images = new Map();
    gallery = undefined;
  }

  function canMove(delta: number) {
    const next = selection.index + delta;
    return selection.count > 1 && next >= 0 && next < selection.count;
  }

  async function move(delta: number): Promise<boolean> {
    if (selection.busy || !canMove(delta)) {
      return false;
    }
    const activeImages = images;
    const next = selection.index + delta;
    publish({ busy: true, failed: false });
    const item = await load(next, true);
    if (activeImages !== images) {
      return false;
    }
    if (!item) {
      publish({ busy: false, failed: true });
      return false;
    }
    stopPlayer();
    publish({
      index: next,
      current: item,
      busy: false,
      failed: false,
      upgrading: false,
      upgradeFailed: false,
    });
    evictDistantImages();
    return true;
  }

  function connectPlayer(next: HTMLVideoElement | undefined, retryFailed = false) {
    const item = selection.current;
    if (!next || item?.kind !== "video" || video === next) {
      return;
    }
    stopPlayer();
    video = next;
    publish({ videoStatus: "preparing" });
    if (!item.connectVideo) {
      next.src = item.src;
      return;
    }
    disconnectVideo = item.connectVideo(
      next,
      (status, retryable = true) => {
        if (video === next && selection.current === item) {
          publish({
            videoStatus: status === "ready" && next.readyState < 2 ? "preparing" : status,
            videoRetryable: retryable,
          });
        }
      },
      retryFailed,
    );
  }

  function stopPlayer() {
    disconnectVideo?.();
    disconnectVideo = undefined;
    if (video?.hasAttribute("src")) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    video = undefined;
  }

  function load(index: number, retryFailed = false): Promise<ImageLightboxItem | null> {
    const cached = images.get(index);
    if (cached) {
      return cached;
    }
    const loader = gallery?.items[index];
    return loader ? prepare(index, () => loader(retryFailed)) : Promise.resolve(null);
  }

  function evictDistantImages() {
    for (const [index, image] of images) {
      if (Math.abs(index - selection.index) > 1) {
        images.delete(index);
        void image.then((item) => item?.release?.());
      }
    }
  }

  destroyRef.onDestroy(dispose);
  return {
    state: state.asReadonly(),
    peek: () => selection,
    reset,
    canMove,
    move,
    connectPlayer: (next) => connectPlayer(next),
    updateVideoStatus: (videoStatus) => publish({ videoStatus }),
    imageUnavailable: (message) => {
      if (gallery?.filePreview && selection.current) {
        publish({ current: { ...selection.current, document: { contents: "", message } } });
      }
    },
    stopPlayer,
    retryVideo: () => {
      const previous = video;
      stopPlayer();
      connectPlayer(previous, true);
    },
    retryDisplayImage: () => {
      const { current, index, upgrading } = selection;
      if (current?.loadDisplayImage && !upgrading) {
        void prepare(index, current.loadDisplayImage, current);
      }
    },
  };
}
