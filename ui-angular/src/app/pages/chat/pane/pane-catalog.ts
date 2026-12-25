import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import { projectCatalogItemForDisplay } from "@openclaw-src/chat/session-catalog-display.js";
import type {
  SessionCatalogProfileRelation,
  SessionCatalogRouteMethods,
  SessionCatalogSession,
  SessionCatalogTranscriptItem,
  SessionsCatalogReadResult,
} from "@openclaw/gateway-protocol";
import { parseDateStringTimestampMs } from "@openclaw/normalization-core/number-coercion";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { downloadBlobFile } from "@ui/lib/download.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import {
  lookupCatalogSession,
  parseCatalogSessionKey,
  type CatalogSessionKey,
} from "@ui/lib/sessions/catalog-key.ts";
import { readCatalogRoute } from "@ui/lib/sessions/catalog-read-method.ts";
import { releaseChatAttachmentPayloads } from "@ui/pages/chat/attachment-payload-store.ts";
import { catalogMessageId } from "@ui/pages/chat/catalog-message-id.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import { scheduleChatScroll } from "@ui/pages/chat/scroll.ts";
import { projectChatFields } from "../platform";
import type { PaneConnection } from "./pane-connection";

registerChatSessionEnglish();

type CatalogHost = NonNullable<Awaited<ReturnType<typeof lookupCatalogSession>>>["host"];
export type PaneCatalogAttachment = NonNullable<SessionsCatalogReadResult["attachments"]>[number];

export type PaneCatalogHistory = {
  catalogMessages: unknown[];
  catalogCursor?: string;
  catalogLoading: boolean;
  catalogSession: SessionCatalogSession | null;
  catalogHost: CatalogHost | null;
  catalogAttachments?: SessionsCatalogReadResult["attachments"];
  catalogPreviewImage?: SessionsCatalogReadResult["previewImage"];
};

type CatalogRoute = {
  readonly catalogId: string;
  readonly hello: ApplicationGatewaySnapshot["hello"];
  readonly generation: number;
  readonly methods: SessionCatalogRouteMethods;
};

/** The transcript of a session that belongs to an agent's own catalog, not to the gateway. */
export interface PaneCatalog {
  /** Null while the pane shows a session of the gateway. */
  readonly key: Signal<CatalogSessionKey | null>;
  /** The fields can be read in a computed. */
  readonly history: Readonly<PaneCatalogHistory>;
  /** How this connection reads and continues the catalog. */
  readonly route: Signal<CatalogRoute | undefined>;
  /** Changes when `open` started over. */
  generation(): number;
  /** Forgets what is shown and reads the session, for another reader relation. */
  open(): void;
  /** The first read of a connection. */
  load(): Promise<boolean>;
  /** Fails when the page could not be read. */
  loadOlder(): Promise<boolean>;
  /** Reads what a shared session of another gateway has gained. */
  poll(): Promise<boolean>;
  /** Also used by Reload. */
  refresh(): void;
  /** Ends the read. With `resume`, the pane is only hidden and `resume()` starts it again. */
  retire(resume?: boolean): void;
  resume(): void;
  handleEvent(event: string): void;
  download(file: PaneCatalogAttachment): Promise<void>;
}

const isOutboundSessionShare = (key: CatalogSessionKey) =>
  key.catalogId === "openclaw" && key.hostId.startsWith("gateway:");

/** Port of ui/src/pages/chat/chat-pane-catalog.ts. */
export function createPaneCatalog(options: {
  context: ApplicationContext;
  /** Undefined only while the page state is being created. */
  host: () => ChatPageHost | undefined;
  alive: () => boolean;
  connection: PaneConnection;
  profileRelation: Signal<SessionCatalogProfileRelation | undefined>;
  readsReady: () => boolean;
}): PaneCatalog {
  const { context, connection, alive } = options;
  const history: PaneCatalogHistory = projectChatFields({
    catalogMessages: [],
    catalogCursor: undefined,
    catalogLoading: false,
    catalogSession: null,
    catalogHost: null,
    catalogAttachments: undefined,
    catalogPreviewImage: undefined,
  });
  const access = projectChatFields<{ route: CatalogRoute | undefined }>({ route: undefined });
  const olderCursors = new Set<string>();
  let generation = 0;
  let active: { controller: AbortController; older: boolean; refresh: boolean } | undefined;
  /** A read that ended because the pane was hidden, and whether it was a refresh. */
  let pending: { refresh: boolean } | undefined;

  const currentKey = () => parseCatalogSessionKey(options.host()?.sessionKey);
  const relationKey = () => JSON.stringify(options.profileRelation());

  const clearAttachments = () => {
    const preview = history.catalogPreviewImage;
    history.catalogAttachments = undefined;
    history.catalogPreviewImage = undefined;
    const host = options.host();
    if (preview && host?.imageLightbox?.src === `data:image/png;base64,${preview.data}`) {
      host.handleCloseImage();
    }
  };
  const forget = () => {
    history.catalogMessages = [];
    clearAttachments();
    history.catalogCursor = undefined;
    history.catalogSession = null;
    history.catalogHost = null;
    access.route = undefined;
  };

  const retire = (resume = false) => {
    const read = active;
    if (!read) {
      if (!resume) {
        pending = undefined;
      }
      return;
    }
    active = undefined;
    pending = resume && !read.older ? { refresh: read.refresh } : undefined;
    if (!read.older) {
      history.catalogLoading = false;
      const host = options.host();
      if (host) {
        host.chatLoading = false;
      }
    }
    read.controller.abort();
  };

  const prependUnique = (messages: unknown[]): unknown[] => {
    const seen = new Set(history.catalogMessages.map(catalogMessageId).filter(Boolean));
    const unique = messages.filter((message) => {
      const id = catalogMessageId(message);
      const isNew = !id || !seen.has(id);
      if (id) {
        seen.add(id);
      }
      return isNew;
    });
    return [...unique, ...history.catalogMessages];
  };

  const load = async (
    key: CatalogSessionKey,
    request: { older?: boolean; metadataOnly?: boolean; refresh?: boolean } = {},
  ): Promise<boolean> => {
    const { older = false, metadataOnly = false, refresh = false } = request;
    const scope = connection.captureConnectionScope();
    if (
      !scope ||
      (older &&
        (!history.catalogCursor || (isOutboundSessionShare(key) && !history.catalogSession)))
    ) {
      return false;
    }
    const { client, state: host } = scope;
    const { snapshot } = context.gateway;
    retire();
    const read = { controller: new AbortController(), older, refresh };
    const { signal } = read.controller;
    active = read;
    const agentId = resolveChatAgentId(host);
    const profileRelation = options.profileRelation();
    const relation = relationKey();
    const { sessionKey } = host;
    const isCurrent = () =>
      untracked(
        () =>
          !signal.aborted &&
          active === read &&
          relationKey() === relation &&
          connection.isConnectionScopeCurrent(scope) &&
          context.gateway.snapshot.hello === snapshot.hello &&
          host.sessionKey === sessionKey &&
          resolveChatAgentId(host) === agentId,
      );
    if (!older && !metadataOnly && !refresh) {
      history.catalogLoading = true;
      history.catalogCursor = undefined;
      olderCursors.clear();
    }
    const unavailable = () => {
      history.catalogSession = null;
      clearAttachments();
      host.lastError = t("chat.sessionRoute.catalogShareUnavailable");
      return false;
    };
    try {
      const previous = access.route;
      const known =
        previous?.catalogId === key.catalogId &&
        previous.hello === snapshot.hello &&
        previous.generation === scope.generation
          ? previous
          : undefined;
      const route =
        known ?? (await readCatalogRoute(client, snapshot, { catalogId: key.catalogId }, signal));
      if (!isCurrent()) {
        return false;
      }
      if (route && !known) {
        access.route = {
          catalogId: key.catalogId,
          hello: snapshot.hello,
          generation: scope.generation,
          methods: route.methods,
        };
      }
      const methods = route?.methods;
      if (!methods?.list || !methods.read) {
        access.route = undefined;
        history.catalogMessages = [];
        return unavailable();
      }
      if (!older) {
        const lookup = await lookupCatalogSession({
          agentId,
          client,
          key,
          profileRelation,
          isCurrent,
          signal,
          listMethod: methods.list,
        });
        if (!lookup || !isCurrent()) {
          return false;
        }
        history.catalogHost = lookup.host;
        history.catalogSession = lookup.session;
        if (
          isOutboundSessionShare(key) &&
          (!lookup.session || !lookup.host?.connected || lookup.host.error)
        ) {
          return unavailable();
        }
        if (lookup.session?.previewImageDigest !== history.catalogPreviewImage?.digest) {
          clearAttachments();
        }
        if (metadataOnly) {
          return true;
        }
      }
      const { catalogCursor, catalogSession } = history;
      const wantImage =
        !older && Boolean(catalogSession?.previewImageDigest) && !history.catalogPreviewImage;
      const page = await client.request<SessionsCatalogReadResult>(
        methods.read,
        {
          agentId,
          catalogId: key.catalogId,
          hostId: key.hostId,
          threadId: key.threadId,
          ...(profileRelation ? { profileRelation } : {}),
          ...(catalogSession?.sourceHomeId ? { sourceHomeId: catalogSession.sourceHomeId } : {}),
          ...(wantImage ? { includePreviewImage: true } : {}),
          limit: 50,
          ...(older && catalogCursor ? { cursor: catalogCursor } : {}),
        },
        { signal },
      );
      if (!isCurrent()) {
        return false;
      }
      // Providers can return file metadata with an explicit preview read, then omit it on refresh.
      if (
        !older &&
        (wantImage || page.attachments !== undefined || !history.catalogSession?.previewImageDigest)
      ) {
        history.catalogAttachments = page.attachments;
      }
      if (wantImage) {
        history.catalogPreviewImage = page.previewImage;
      }
      if (older && catalogCursor) {
        olderCursors.add(catalogCursor);
      }
      const messages = page.items
        .toReversed()
        .map(catalogItemMessage)
        .filter((message) => message !== null);
      const retained = refresh ? retainedBefore(history.catalogMessages, messages) : null;
      const next = older
        ? prependUnique(messages)
        : retained
          ? [...retained, ...messages]
          : messages;
      const added = next.length > history.catalogMessages.length;
      const exhausted =
        older &&
        (!page.nextCursor ||
          page.nextCursor === catalogCursor ||
          olderCursors.has(page.nextCursor));
      history.catalogMessages = next;
      if (!retained) {
        history.catalogCursor = exhausted ? undefined : page.nextCursor;
        if (refresh) {
          olderCursors.clear();
        }
      }
      if (!older) {
        host.lastError = null;
      }
      scheduleChatScroll(host, !older && !refresh);
      return !older || added || !exhausted;
    } catch (error) {
      if (isCurrent()) {
        if (older) {
          // The older history reports it, with a retry.
          throw error;
        }
        clearAttachments();
        host.lastError = formatUiError(error);
      }
      return false;
    } finally {
      if (isCurrent() && !older) {
        history.catalogLoading = false;
        host.chatLoading = false;
      }
      if (active === read) {
        active = undefined;
      }
    }
  };
  const loadCurrent = async (request?: Parameters<typeof load>[1]) => {
    const key = currentKey();
    return key ? untracked(() => load(key, request)) : false;
  };

  const resume = () => {
    if (pending) {
      void loadCurrent({ refresh: pending.refresh });
    }
  };

  const download = async (file: PaneCatalogAttachment): Promise<void> => {
    const scope = connection.captureConnectionScope();
    const key = currentKey();
    const { route } = access;
    if (!scope || !key || !route?.methods.read || !history.catalogAttachments?.includes(file)) {
      return;
    }
    const { client, state: host } = scope;
    const profileRelation = options.profileRelation();
    const relation = relationKey();
    const agentId = resolveChatAgentId(host);
    const { sessionKey } = host;
    // A pending download belongs to this reader and thread, including across reconnects.
    const isCurrent = () =>
      untracked(
        () =>
          connection.isConnectionScopeCurrent(scope) &&
          context.gateway.snapshot.hello === route.hello &&
          access.route === route &&
          host.sessionKey === sessionKey &&
          resolveChatAgentId(host) === agentId &&
          relationKey() === relation &&
          history.catalogAttachments?.some((item) => item.digest === file.digest),
      );
    try {
      const sourceHomeId = history.catalogSession?.sourceHomeId;
      const page = await client.request<SessionsCatalogReadResult>(route.methods.read, {
        agentId,
        catalogId: key.catalogId,
        hostId: key.hostId,
        threadId: key.threadId,
        ...(profileRelation ? { profileRelation } : {}),
        ...(sourceHomeId ? { sourceHomeId } : {}),
        limit: 1,
        downloadAttachmentDigest: file.digest,
      });
      if (!isCurrent()) {
        return;
      }
      const payload = page.downloadedAttachment;
      const bytes =
        payload?.digest === file.digest && payload.data.length === Math.ceil(file.sizeBytes / 3) * 4
          ? Uint8Array.from(atob(payload.data), (char) => char.charCodeAt(0))
          : undefined;
      if (bytes?.byteLength !== file.sizeBytes) {
        throw new Error(t("chat.sessionRoute.catalogShareUnavailable"));
      }
      downloadBlobFile(file.name, new Blob([bytes], { type: file.mimeType }));
    } catch (error) {
      if (isCurrent()) {
        host.lastError = formatUiError(error);
      }
    }
  };

  inject(DestroyRef).onDestroy(() => untracked(retire));

  return {
    key: computed(currentKey),
    history,
    route: computed(() => access.route),
    generation: () => generation,
    open: () =>
      untracked(() => {
        const host = options.host();
        const key = currentKey();
        if (!host || !key || !alive()) {
          return;
        }
        generation += 1;
        retire();
        forget();
        releaseChatAttachmentPayloads(host.chatAttachments);
        host.chatAttachments = [];
        host.composerDraftChanged?.();
        host.chatLoading = true;
        void load(key);
      }),
    load: () => loadCurrent(),
    loadOlder: () => loadCurrent({ older: true }),
    poll: async () => {
      const key = untracked(currentKey);
      return key && !active && isOutboundSessionShare(key) && untracked(options.readsReady)
        ? loadCurrent({ refresh: true })
        : false;
    },
    refresh: () => void loadCurrent(),
    retire: (keep) => untracked(() => retire(keep)),
    resume: () => untracked(resume),
    handleEvent: (event) =>
      untracked(() => {
        const key = currentKey();
        if (!key) {
          return;
        }
        if (event === "sessions.catalog.routes.changed") {
          retire();
          forget();
          pending = { refresh: false };
          if (options.readsReady()) {
            resume();
          }
        } else if (
          event === "terminal.exit" &&
          history.catalogSession?.canContinue === false &&
          !pending
        ) {
          // The session may be continued here now.
          void load(key, { metadataOnly: !history.catalogLoading });
        }
      }),
    download: (file) => untracked(() => download(file)),
  };
}

/** The earlier messages that stay, when the page only adds to the end of what is shown. */
function retainedBefore(shown: unknown[], page: unknown[]): unknown[] | null {
  const firstId = catalogMessageId(page[0]);
  const overlap = firstId
    ? shown.findIndex((message) => catalogMessageId(message) === firstId)
    : -1;
  const tail = overlap < 0 ? [] : shown.slice(overlap);
  const continues =
    overlap >= 0 &&
    page.length >= tail.length &&
    tail.every((message, index) => {
      const id = catalogMessageId(message);
      return id !== null && id === catalogMessageId(page[index]);
    });
  return continues ? shown.slice(0, overlap) : null;
}

function catalogItemMessage(item: SessionCatalogTranscriptItem): Record<string, unknown> | null {
  const message = projectCatalogItemForDisplay(item);
  if (!message) {
    return null;
  }
  const timestamp = parseDateStringTimestampMs(item.timestamp);
  const { sender } = item;
  return {
    ...message,
    ...(timestamp == null ? {} : { timestamp }),
    ...(item.type === "userMessage"
      ? {
          senderLabel: sender?.label ?? t("sessionsView.user"),
          ...(sender
            ? {
                __openclaw: {
                  ...asOptionalRecord(message["__openclaw"]),
                  senderIdentity: sender.identity,
                  senderId: sender.identity.id,
                  senderName: sender.label,
                  senderProfileAvatarUrl: sender.avatarUrl,
                },
              }
            : {}),
        }
      : {}),
  };
}
