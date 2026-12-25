import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { isCrossOriginHttpSource } from "@ui/pages/chat/components/chat-attachment-href.ts";
import { readResponseBytesWithinLimit } from "@ui/pages/chat/components/chat-response-bytes.ts";
import { observeIntersection } from "../../../core/adapters/observers";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

const SVG_PREVIEW_MAX_BYTES = 256 * 1024;
const SVG_PREVIEW_FETCH_TIMEOUT_MS = 10_000;
const VIEWPORT_MARGIN = "240px 0px";

export type SvgPreviewSource = { src: string; sourceIdentity: string; sizeBytes?: number };

export type SvgPreviewView =
  | { readonly status: "loading" }
  /** Use `url` only as an image source: an <img> cannot run the SVG's scripts. */
  | { readonly status: "ready"; readonly url: string }
  /** Show the file as a download. */
  | { readonly status: "failed" };

export type SvgPreview = {
  readonly view: Signal<SvgPreviewView>;
  /** The image could not be decoded. */
  imageFailed(url: string): void;
  imageLoaded(): void;
  /** Hands the image to a viewer that may outlive this preview. */
  open(): void;
};

type RenderSource = { url: string; retainCount: number; retired: boolean };

/** Loads an SVG once `element` is near the viewport, and shows it through an object URL. */
export function createSvgPreview(
  source: () => SvgPreviewSource,
  options: AdapterOptions & {
    element: () => Element | undefined;
    /** Call `release` when the viewer is done with the address. */
    onOpen?: (url: string, release: () => void) => void;
    /** The preview has its final size: the image loaded, or it failed. */
    onMediaLoaded?: () => void;
  },
): SvgPreview {
  const injector = adapterInjector(createSvgPreview, options);
  const scope = computed(
    () => {
      const { src, sourceIdentity, sizeBytes } = source();
      return { src, sourceIdentity, sizeBytes };
    },
    { equal: sameScope },
  );
  type Scope = ReturnType<typeof scope>;
  const admitted = signal<Scope | null>(null);
  const held = signal<{ scope: Scope; result: RenderSource | "failed" } | null>(null);

  effect(
    (onCleanup) => {
      const element = options.element();
      const current = scope();
      if (!element || !current.src.trim() || admitted() === current) {
        return;
      }
      const stop = untracked(() =>
        observeIntersection(
          [element],
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              admitted.set(current);
            }
          },
          { rootMargin: VIEWPORT_MARGIN },
        ),
      );
      onCleanup(stop);
    },
    { injector },
  );

  const fail = (failedScope: Scope) => {
    held.set({ scope: failedScope, result: "failed" });
    options.onMediaLoaded?.();
  };
  const retire = (retired: RenderSource) => {
    retired.retired = true;
    if (retired.retainCount === 0) {
      URL.revokeObjectURL(retired.url);
    }
  };

  effect(
    (onCleanup) => {
      const current = scope();
      if (admitted() !== current) {
        return;
      }
      const controller = new AbortController();
      let shown: RenderSource | undefined;
      onCleanup(() => {
        controller.abort();
        if (shown && !shown.retired) {
          retire(shown);
        }
      });
      void readSvg(current, controller.signal).then(
        (bytes) => {
          if (!controller.signal.aborted) {
            shown = {
              url: URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" })),
              retainCount: 0,
              retired: false,
            };
            held.set({ scope: current, result: shown });
          }
        },
        () => {
          if (!controller.signal.aborted) {
            fail(current);
          }
        },
      );
    },
    { injector },
  );

  const image = computed(() => {
    const value = held();
    return value !== null && value.scope === scope() ? value.result : null;
  });

  return {
    view: computed((): SvgPreviewView => {
      const value = image();
      if (value === null) {
        return { status: "loading" };
      }
      return value === "failed" ? { status: "failed" } : { status: "ready", url: value.url };
    }),
    imageFailed(url) {
      const value = untracked(image);
      if (value !== null && value !== "failed" && value.url === url) {
        retire(value);
        fail(untracked(scope));
      }
    },
    imageLoaded: () => options.onMediaLoaded?.(),
    open() {
      const opened = untracked(image);
      if (opened === null || opened === "failed" || !options.onOpen) {
        return;
      }
      opened.retainCount += 1;
      let released = false;
      options.onOpen(opened.url, () => {
        if (released) {
          return;
        }
        released = true;
        opened.retainCount -= 1;
        if (opened.retired && opened.retainCount === 0) {
          URL.revokeObjectURL(opened.url);
        }
      });
    },
  };
}

async function readSvg(
  { src, sizeBytes }: { src: string; sizeBytes?: number },
  abort: AbortSignal,
): Promise<ArrayBuffer> {
  if (
    (sizeBytes !== undefined && sizeBytes > SVG_PREVIEW_MAX_BYTES) ||
    isCrossOriginHttpSource(src)
  ) {
    throw new Error("SVG attachment exceeds the preview budget or origin policy");
  }
  const deadline = new AbortController();
  const timeout = setTimeout(
    () => deadline.abort(new DOMException("SVG attachment fetch timed out", "TimeoutError")),
    SVG_PREVIEW_FETCH_TIMEOUT_MS,
  );
  const stop = () => {
    clearTimeout(timeout);
    deadline.abort();
  };
  abort.addEventListener("abort", stop, { once: true });
  try {
    const response = await fetch(src, {
      credentials: "same-origin",
      headers: { Accept: "image/svg+xml" },
      method: "GET",
      signal: deadline.signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("SVG attachment is unavailable");
    }
    const content = await readResponseBytesWithinLimit(response, SVG_PREVIEW_MAX_BYTES);
    if (!content) {
      throw new Error("SVG attachment exceeds the preview budget");
    }
    return content;
  } finally {
    clearTimeout(timeout);
    abort.removeEventListener("abort", stop);
  }
}
