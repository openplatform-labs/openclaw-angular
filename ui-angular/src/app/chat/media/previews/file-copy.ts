import { DestroyRef, signal, untracked, type Signal } from "@angular/core";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type FileCopyAction = "path" | "contents";
export type FileCopyFeedback = Partial<Record<FileCopyAction, "copied" | "failed">>;

export type FileCopy = {
  /** Shown for a moment after each attempt. */
  readonly feedback: Signal<FileCopyFeedback>;
  copy(action: FileCopyAction): void;
  /** Call when another file is shown. */
  reset(): void;
};

/** Copies the path or the text of the open file. Only the latest attempt of an action reports. */
export function createFileCopy(
  content: () => SidebarContent | null,
  options: AdapterOptions & {
    /** The edited text, when it can differ from the file. */
    currentText?: () => string;
    isActive?: () => boolean;
  } = {},
): FileCopy {
  const injector = adapterInjector(createFileCopy, options);
  const feedback = signal<FileCopyFeedback>({});
  const attempts = new Map<FileCopyAction, object>();
  const timers = new Map<FileCopyAction, ReturnType<typeof globalThis.setTimeout>>();
  const clear = () => {
    for (const timer of timers.values()) {
      globalThis.clearTimeout(timer);
    }
    timers.clear();
    attempts.clear();
  };
  injector.get(DestroyRef).onDestroy(clear);

  return {
    feedback: feedback.asReadonly(),
    reset() {
      clear();
      feedback.set({});
    },
    copy(action) {
      const file = untracked(content);
      if (file?.kind !== "file") {
        return;
      }
      const attempt = {};
      attempts.set(action, attempt);
      const isCurrent = () =>
        attempts.get(action) === attempt &&
        untracked(content) === file &&
        (options.isActive?.() ?? true);
      const text =
        action === "path" ? file.path : untracked(options.currentText ?? (() => file.content));
      void copyToClipboard(text, isCurrent).then((copied) => {
        if (!isCurrent()) {
          return;
        }
        feedback.update((value) => ({ ...value, [action]: copied ? "copied" : "failed" }));
        globalThis.clearTimeout(timers.get(action));
        timers.set(
          action,
          globalThis.setTimeout(
            () => {
              timers.delete(action);
              feedback.update((value) => ({ ...value, [action]: undefined }));
            },
            copied ? 1500 : 2000,
          ),
        );
      });
    },
  };
}
