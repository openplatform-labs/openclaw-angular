import { DestroyRef, signal, untracked, type Signal } from "@angular/core";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { downloadBlobFile, downloadHref } from "@ui/lib/download.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { FileReaderDownload } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

registerEnglishCatalog(registerFilePreviewEnglish);

export type FileDownload = {
  readonly pending: Signal<boolean>;
  /** Does nothing while a download runs. */
  start(): void;
};

/**
 * Saves a file that must be requested first. A result that arrives after the scope changed or the
 * owner was destroyed is not saved.
 */
export function createFileDownload(
  source: {
    /** Session, connection and file. */
    scopeKey: () => string;
    download: (signal: AbortSignal) => Promise<FileReaderDownload | null>;
    disabled?: () => boolean;
    /** Keeps the owner of the file alive. The returned function runs once, when the download ends. */
    onStart?: () => () => void;
  },
  options?: AdapterOptions,
): FileDownload {
  const injector = adapterInjector(createFileDownload, options);
  const pending = signal(false);
  let running: { controller: AbortController; release: () => void } | null = null;
  injector.get(DestroyRef).onDestroy(() => {
    running?.controller.abort();
    running?.release();
  });

  const run = async () => {
    const controller = new AbortController();
    const scopeKey = untracked(source.scopeKey);
    const releaseOwner = source.onStart?.();
    const request = {
      controller,
      release() {
        if (running === request) {
          running = null;
          pending.set(false);
          releaseOwner?.();
        }
      },
    };
    running = request;
    pending.set(true);
    const isCurrent = () => !controller.signal.aborted && untracked(source.scopeKey) === scopeKey;
    try {
      const file = await source.download(controller.signal);
      if (file && isCurrent()) {
        if ("blob" in file) {
          downloadBlobFile(file.filename, file.blob);
        } else {
          downloadHref(file.url, file.filename);
        }
      }
    } catch (error) {
      if (isCurrent()) {
        showToast({
          severity: "error",
          message: t("chat.detailPanel.downloadFailed", { error: formatUiError(error) }),
        });
      }
    } finally {
      request.release();
    }
  };

  return {
    pending: pending.asReadonly(),
    start() {
      if (!running && !untracked(source.disabled ?? (() => false))) {
        void run();
      }
    },
  };
}
