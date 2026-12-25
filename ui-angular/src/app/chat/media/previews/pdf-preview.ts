import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { safeAttachmentHref } from "@ui/pages/chat/components/chat-attachment-href.ts";
import { createPdfPreviewWorker } from "@ui/pages/chat/components/chat-pdf-worker.ts";
import { readResponseBytesWithinLimit } from "@ui/pages/chat/components/chat-response-bytes.ts";
import type { FilePreviewSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { createScopedRead } from "./scoped-read";

registerEnglishCatalog(registerChatComposerEnglish);

export const PDF_PREVIEW_MAX_BYTES = 16 * 1024 * 1024;
const PDF_PREVIEW_TIMEOUT_MS = 10_000;
const PDF_VIEWER_FRAGMENT = "#view=FitH&navpanes=0&zoom=page-width&pagemode=none";

export type PdfPreviewSource = {
  src: string;
  /** Names the file apart from its ticket, so that a renewed `src` keeps the open reader. */
  sourceIdentity: string;
  sizeBytes?: number;
  /** Requests the file instead of reading `src`. */
  file?: FilePreviewSource;
};

export type PdfPreviewView =
  | { readonly status: "loading" }
  /**
   * `url` is a blob: address of this page's worker. Show it in a frame with
   * referrerpolicy="no-referrer", and keep that frame while the address changes.
   */
  | { readonly status: "ready"; readonly url: string }
  /** Offer `file.download` when there is a file, else this address. */
  | { readonly status: "unavailable"; readonly downloadHref: string | undefined };

export function createPdfPreview(
  source: () => PdfPreviewSource,
  options?: AdapterOptions,
): Signal<PdfPreviewView> {
  const injector = adapterInjector(createPdfPreview, options);
  const current = computed(source);
  const scope = computed(
    () => {
      const { src, sourceIdentity, sizeBytes, file } = current();
      return [
        sourceIdentity,
        sourceIdentity ? undefined : src,
        sizeBytes,
        Boolean(src || file),
      ] as const;
    },
    { equal: (left, right) => left.every((value, index) => Object.is(value, right[index])) },
  );
  const oversized = computed(() => {
    const size = scope()[2];
    return size !== undefined && size > PDF_PREVIEW_MAX_BYTES;
  });
  const src = computed(() => current().src);
  const file = computed(() => current().file);
  // A media notification republishes equal values as a new object; only a changed ticket or grant
  // may download the document again.
  const request = computed(() =>
    oversized() || !scope()[3] ? null : { src: src(), file: file() },
  );
  const read = createScopedRead(
    {
      scope,
      request,
      read: (wanted, _scope, abort) => readPdf(wanted, abort),
      equal: equalBytes,
    },
    { injector },
  );
  const bytes = computed(() => {
    const value = read();
    return value.status === "ready" ? value.value : null;
  });
  const hasBytes = computed(() => bytes() !== null);
  const url = signal<string | null>(null);
  const failed = signal(false);
  const reader = signal<ReturnType<typeof createPdfPreviewWorker> | null>(null);

  // One worker for as long as there are bytes of one file.
  effect(
    (onCleanup) => {
      scope();
      if (!hasBytes()) {
        return;
      }
      untracked(() => {
        url.set(null);
        failed.set(false);
        try {
          const next = createPdfPreviewWorker(
            (value) => url.set(value),
            () => failed.set(true),
          );
          reader.set(next);
          onCleanup(() => {
            next.dispose();
            reader.set(null);
            url.set(null);
          });
        } catch {
          failed.set(true);
        }
      });
    },
    { injector },
  );
  effect(
    () => {
      const content = bytes();
      if (content) {
        reader()?.show(content);
      }
    },
    { injector },
  );

  return computed((): PdfPreviewView => {
    const state = read();
    if (oversized() || state.status === "failed" || (state.status === "ready" && failed())) {
      return { status: "unavailable", downloadHref: safeAttachmentHref(src()) };
    }
    const address = url();
    return state.status === "ready" && address !== null
      ? { status: "ready", url: address + PDF_VIEWER_FRAGMENT }
      : { status: "loading" };
  });
}

async function readPdf(
  { src, file }: { src: string; file: FilePreviewSource | undefined },
  abort: AbortSignal,
): Promise<ArrayBuffer> {
  const deadline = new AbortController();
  const timeout = setTimeout(() => deadline.abort(), PDF_PREVIEW_TIMEOUT_MS);
  const stop = () => {
    clearTimeout(timeout);
    deadline.abort();
  };
  abort.addEventListener("abort", stop, { once: true });
  try {
    const original = file ? await file.download(deadline.signal) : null;
    deadline.signal.throwIfAborted();
    if (file && !original) {
      throw new Error("PDF file unavailable");
    }
    const response =
      original && "blob" in original
        ? new Response(original.blob)
        : await fetch(original?.url ?? src, {
            credentials: "same-origin",
            redirect: "error",
            signal: deadline.signal,
          });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("PDF attachment unavailable");
    }
    const bytes = await readResponseBytesWithinLimit(response, PDF_PREVIEW_MAX_BYTES);
    if (!bytes) {
      throw new Error("PDF attachment exceeds preview limit");
    }
    return bytes;
  } finally {
    clearTimeout(timeout);
    abort.removeEventListener("abort", stop);
  }
}

function equalBytes(before: ArrayBuffer, next: ArrayBuffer): boolean {
  if (before.byteLength !== next.byteLength) {
    return false;
  }
  const right = new Uint8Array(next);
  return new Uint8Array(before).every((byte, index) => byte === right[index]);
}
