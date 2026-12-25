import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { t } from "@ui/i18n/index.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { captureChatConnectionOwner } from "@ui/pages/chat/chat-connection-owner.ts";
import {
  captureOlderHistoryWindow,
  chatHistoryOlderSelector,
  readOlderHistoryWindow,
} from "@ui/pages/chat/chat-history-request.ts";
import {
  formatChatHistoryLoadError,
  isRetryableChatReadError,
} from "@ui/pages/chat/chat-history-retry.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import {
  prependNativeHistoryPage,
  revealCatalogPage,
  type StagedOlderHistory,
} from "@ui/pages/chat/chat-older-history-page.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";

const COMPACT_FILL_RELEASE_MS = 2_000;

export type OlderHistoryError = { readonly message: string; readonly retryMessage?: boolean };

/** Older messages of a conversation that lives in an agent's own session catalog. */
export type CatalogOlderHistory = {
  readonly history: Parameters<typeof revealCatalogPage>[2];
  loadPage(): Promise<boolean>;
};

export type LoadOlderOptions = {
  /** The reader asked for it: reads on, up to three pages, until something visible appears. */
  readerIntent?: boolean;
  /** A small page that fills the viewport after a compact opening. */
  compactFill?: boolean;
  /** Nothing waits for this fill, so a slow one reports no error. */
  background?: boolean;
};

export type OlderHistory = {
  readonly hasOlder: Signal<boolean>;
  readonly loading: Signal<boolean>;
  readonly error: Signal<OlderHistoryError | null>;
  /** Older messages exist, but the last read added none: wait for the reader to ask again. */
  readonly autoLoadBlocked: Signal<boolean>;
  load(options?: LoadOlderOptions): Promise<boolean>;
  /** Joins a running read and waits for it to finish, for navigation to a message. */
  loadForNavigation(): Promise<boolean>;
  /** Loads for search, which must hear about a slow background fill. */
  loadForSearch(): Promise<boolean>;
  allowAutoLoad(): void;
  /** Drops running and staged reads. */
  retire(): void;
  /** Also forgets the error and the block, for another conversation. */
  reset(): void;
};

type OlderRead = {
  controller: AbortController;
  background: boolean;
  waiters?: PromiseWithResolvers<boolean>;
  finished: PromiseWithResolvers<boolean>;
  released: boolean;
};

const newStage = (): StagedOlderHistory => ({
  controller: new AbortController(),
  page: null,
  load: null,
});

/** Pages backwards through a transcript. Needs an injection context. */
export function createOlderHistory(options: {
  paneId: string;
  host: ChatPageHost;
  catalog?: CatalogOlderHistory;
  /** A read was dropped: the viewport may fill itself again. */
  onRetired?: () => void;
}): OlderHistory {
  const { host, catalog, paneId } = options;
  const loading = signal(false);
  const error = signal<OlderHistoryError | null>(null);
  const autoLoadBlocked = signal(false);
  let active: OlderRead | undefined;
  let staged = newStage();
  let destroyed = false;

  const hasOlder = () =>
    parseCatalogSessionKey(host.sessionKey)
      ? Boolean(catalog?.history.catalogCursor && !catalog.history.catalogLoading)
      : !host.chatLoading && chatHistoryOlderSelector(host) !== null;

  const clearStaged = () => {
    staged.controller.abort();
    staged = newStage();
  };

  const retire = (interrupted = false) => {
    delete chatHistoryRequests(host).retireOlderPages;
    const read = active;
    if (read && interrupted) {
      read.released = true;
    } else {
      active = undefined;
    }
    read?.controller.abort();
    clearStaged();
    if (untracked(loading) || read) {
      if (interrupted) {
        error.set({ message: t("chat.thread.earlierInterrupted"), retryMessage: true });
      }
      loading.set(false);
      options.onRetired?.();
    }
  };

  // The unchanged paging code reports progress through these two fields.
  const pane = {
    paneId,
    history: {
      get loadingOlder() {
        return untracked(loading);
      },
      set loadingOlder(value) {
        loading.set(value);
      },
      get olderError(): { message: string; retryMessage?: boolean } | null {
        return untracked(error);
      },
      set olderError(value) {
        error.set(value);
      },
    },
  };

  const load = async (request: LoadOlderOptions = {}): Promise<boolean> => {
    const { readerIntent = true, compactFill = false, background = false } = request;
    const previous = active;
    if (previous && !previous.released) {
      return (previous.waiters ??= Promise.withResolvers<boolean>()).promise;
    }
    if (destroyed || untracked(loading) || !untracked(hasOlder)) {
      return false;
    }
    const read: OlderRead = {
      controller: new AbortController(),
      background,
      finished: Promise.withResolvers<boolean>(),
      released: false,
    };
    active = read;
    previous?.finished.resolve(read.finished.promise);
    previous?.controller.abort();
    const { signal: abortSignal } = read.controller;
    const { sessionKey } = host;
    const ownsConnection = captureChatConnectionOwner(host);
    const agentId = resolveChatAgentId(host);
    const isCurrent = () =>
      !destroyed &&
      !abortSignal.aborted &&
      ownsConnection() &&
      host.sessionKey === sessionKey &&
      resolveChatAgentId(host) === agentId;
    let release: ReturnType<typeof setTimeout> | undefined;
    let waitError: OlderHistoryError | undefined;
    let prepended = false;
    error.set(null);
    try {
      if (parseCatalogSessionKey(sessionKey)) {
        if (!catalog) {
          return false;
        }
        const count = catalog.history.catalogMessages.length;
        loading.set(true);
        prepended = await catalog.loadPage();
        if (prepended && readerIntent) {
          prepended = await revealCatalogPage(
            host,
            paneId,
            catalog.history,
            count,
            isCurrent,
            catalog.loadPage,
          );
        }
        return prepended;
      }
      const window = captureOlderHistoryWindow(host);
      if (!window.selector) {
        return false;
      }
      chatHistoryRequests(host).retireOlderPages = () => {
        if (!destroyed) {
          retire(true);
        }
      };
      const stage = staged;
      const waits = !stage.page?.isCurrent();
      loading.set(waits);
      let first;
      if (waits && !stage.load) {
        if (compactFill) {
          release = setTimeout(() => {
            if (!isCurrent()) {
              return;
            }
            read.released = true;
            loading.set(false);
            if (read.waiters && !read.background) {
              waitError = { message: t("chat.historyRequestTimedOut"), retryMessage: true };
              error.set(waitError);
              read.waiters.resolve(false);
            }
          }, COMPACT_FILL_RELEASE_MS);
        }
        first = await readOlderHistoryWindow(window, abortSignal, compactFill);
        if (!first) {
          return false;
        }
      }
      prepended = await prependNativeHistoryPage(pane, host, stage, read, window, first, {
        readerIntent,
        compactFill,
        isCurrent,
        clearStaged,
      });
      return prepended;
    } catch (cause) {
      prepended = false;
      if (isCurrent()) {
        error.set({
          message: formatChatHistoryLoadError(cause),
          retryMessage:
            isRetryableChatReadError(cause, "chat.history") ||
            (cause instanceof GatewayRequestError && cause.gatewayCode === "UNAVAILABLE"),
        });
      }
      return false;
    } finally {
      clearTimeout(release);
      read.waiters?.resolve(prepended);
      read.finished.resolve(prepended);
      if (active === read) {
        active = undefined;
        if (waitError && untracked(error) === waitError) {
          error.set(null);
        }
        const more = untracked(hasOlder);
        if (!prepended || !more) {
          autoLoadBlocked.set(more);
        }
        loading.set(false);
      }
    }
  };

  inject(DestroyRef).onDestroy(() => {
    retire();
    destroyed = true;
  });

  return {
    hasOlder: computed(hasOlder),
    loading: loading.asReadonly(),
    error: error.asReadonly(),
    autoLoadBlocked: autoLoadBlocked.asReadonly(),
    load,
    loadForNavigation() {
      const read = active;
      if (read && !read.controller.signal.aborted) {
        return read.finished.promise;
      }
      const started = load();
      return active && active !== read ? active.finished.promise : started;
    },
    loadForSearch() {
      if (active) {
        active.background = false;
      }
      return load({ readerIntent: false });
    },
    allowAutoLoad: () => autoLoadBlocked.set(false),
    retire: () => retire(),
    reset() {
      retire();
      error.set(null);
      autoLoadBlocked.set(false);
    },
  };
}
