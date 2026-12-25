import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { downloadBlobFile } from "@ui/lib/download.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { AttachmentSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

registerEnglishCatalog(registerChatComposerEnglish);

export type AttachmentDownloadSource = {
  readonly content: AttachmentSidebarContent | null;
  /** A new object stops the running download: `operationScope` of the detail panel. */
  readonly scope: object;
};

export type AttachmentDownload = {
  readonly pending: Signal<boolean>;
  /** Why the last download failed, or null. */
  readonly error: Signal<{ readonly cause: unknown } | null>;
  start(): void;
};

/**
 * Saves an attachment that has to be requested first, one request at a time. A download that ends
 * after the attachment, session, agent or connection changed is dropped.
 */
export function createAttachmentDownload(
  source: () => AttachmentDownloadSource,
  options?: AdapterOptions,
): AttachmentDownload {
  const injector = adapterInjector(createAttachmentDownload, options);
  const state = signal<{
    readonly scope: object;
    readonly controller: AbortController;
    readonly error: { readonly cause: unknown } | null;
    readonly pending: boolean;
  } | null>(null);
  const scope = computed(() => source().scope);
  const current = computed(() => {
    const attempt = state();
    return attempt?.scope === scope() ? attempt : null;
  });
  const abort = () => untracked(state)?.controller.abort();
  effect(
    () => {
      scope();
      abort();
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(abort);

  return {
    pending: computed(() => current()?.pending ?? false),
    error: computed(() => current()?.error ?? null),
    start() {
      const { content, scope: started } = untracked(source);
      const read = content?.download;
      if (!content || !read || untracked(current)?.pending) {
        return;
      }
      const controller = new AbortController();
      state.set({ scope: started, controller, error: null, pending: true });
      const isCurrent = () =>
        !controller.signal.aborted && untracked(current)?.controller === controller;
      const save = async () => {
        const blob = await read(controller.signal);
        if (!isCurrent()) {
          return;
        }
        if (!blob) {
          throw new Error(t("chat.attachments.unavailable"));
        }
        downloadBlobFile(content.title, blob);
      };
      const settle = (error: { readonly cause: unknown } | null) => {
        if (isCurrent()) {
          state.set({ scope: started, controller, error, pending: false });
        }
      };
      save().then(
        () => settle(null),
        (cause: unknown) => settle({ cause }),
      );
    },
  };
}
