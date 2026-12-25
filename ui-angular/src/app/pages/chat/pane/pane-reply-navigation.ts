import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationContext } from "@ui/app/context.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import type { ChatPaneReplyNavigation } from "@ui/pages/chat/chat-pane-reply-navigation.ts";
import type { ReplyMessageStatus } from "@ui/pages/chat/components/chat-reply-preview.ts";
import type { ChatPaneInputSignals } from "../../../chat/contracts/chat-pane";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { Transcript } from "../../../chat/transcript/engine";
import type { PaneState } from "./pane-state";

registerChatMessageMetadataEnglish();

type RevealedMessage = { sessionId: string; keys: ReadonlySet<string> };
type ReplyMessage = { message?: unknown; status?: "missing" | "oversized" };

/** What the transcript shows of messages that others reply to. */
export type PaneReplyAccess = {
  /** Changes when `read` or `status` may answer differently. */
  readonly revision: number;
  /** The message that is being looked up. */
  readonly navigationId: string | null;
  /** Rows of the message that was found last. */
  readonly revealedMessageKeys: ReadonlySet<string> | undefined;
  readonly read: (messageId: string) => unknown;
  readonly status: (messageId: string) => ReplyMessageStatus | undefined;
  readonly open: (messageId: string) => Promise<void>;
};

export interface PaneReplyNavigation {
  /** Undefined for catalog sessions. */
  readonly access: Signal<PaneReplyAccess | undefined>;
  /** Without `route`, a selected pane puts the message into the address and opens it from there. */
  open(messageId: string, route?: URL): Promise<void>;
  /** For another connection. */
  retire(): void;
}

/** The members of the pane that reveal-original-message.ts reads. */
type RevealTarget = Pick<
  ChatPaneReplyNavigation,
  | "active"
  | "presented"
  | "presentationId"
  | "routeMessageId"
  | "routeFace"
  | "context"
  | "revealedMessage"
  | "revealHistoryRetry"
  | "openReplyMessage"
  | "onSidebarPanelOpened"
  | "awaitDomCommit"
> & {
  history: { olderError: { message: string; retryMessage?: boolean } | null };
  transcript: Pick<Transcript, "revealMessage">;
};

/** Port of ui/src/pages/chat/chat-pane-reply-navigation.ts. */
export function createPaneReplyNavigation(options: {
  context: ApplicationContext;
  inputs: Pick<ChatPaneInputSignals, "presentationId" | "routeFace" | "routeMessageId">;
  state: PaneState;
  transcript: Transcript;
  panels: Pick<PanePanels, "onSidebarPanelOpened">;
  awaitDomCommit: () => Promise<boolean>;
}): PaneReplyNavigation {
  const { context, inputs, transcript, panels, awaitDomCommit } = options;
  const { host, run, active, presented, alive } = options.state;
  const revealed = signal<RevealedMessage | undefined>(undefined);
  const navigation = signal<{ sessionKey: string; messageId: string } | null>(null);
  const retired = signal(0);

  const messages = computed(
    () => {
      retired();
      run.nonText();
      return host.chatMessages;
    },
    { equal: Object.is },
  );
  let revision = 0;
  const replies = computed(() => {
    const byId = new Map<string, ReplyMessage>();
    for (const message of messages() ?? []) {
      const { replyTarget } = normalizeMessage(message);
      const meta = asOptionalRecord(asOptionalRecord(message)?.["__openclaw"]);
      const result = asOptionalRecord(meta?.replyToMessage);
      if (replyTarget?.kind === "id" && result) {
        byId.set(
          replyTarget.id,
          result.ok && result.message
            ? { message: result.message }
            : { status: result.unavailableReason === "oversized" ? "oversized" : "missing" },
        );
      }
    }
    revision += 1;
    return { revision, byId };
  });
  const read = (messageId: string): unknown => replies().byId.get(messageId)?.message;
  const status = (messageId: string): ReplyMessageStatus | undefined => {
    const reply = replies().byId.get(messageId);
    return reply?.message ? undefined : (reply?.status ?? "pending");
  };

  const open = async (messageId: string, route?: URL): Promise<void> => {
    const { sessionKey, currentSessionId } = host;
    if (!alive() || parseCatalogSessionKey(sessionKey)) {
      return;
    }
    const face = inputs.routeFace();
    if (!route && active() && presented() && currentSessionId && face) {
      const destination = new URL(window.location.href);
      destination.searchParams.set("message", messageId);
      destination.searchParams.set("transcript", currentSessionId);
      destination.hash = "";
      context.replace(face, destination);
      return;
    }
    const current = { sessionKey, messageId };
    navigation.set(current);
    const isCurrent = () =>
      alive() &&
      untracked(navigation) === current &&
      areUiSessionKeysEquivalent(host.sessionKey, sessionKey) &&
      host.currentSessionId === currentSessionId;
    const target: RevealTarget = {
      get active() {
        return untracked(active);
      },
      get presented() {
        return untracked(presented);
      },
      get presentationId() {
        return untracked(inputs.presentationId);
      },
      get routeMessageId() {
        return untracked(inputs.routeMessageId);
      },
      get routeFace() {
        return untracked(inputs.routeFace);
      },
      context,
      get revealedMessage() {
        return untracked(revealed);
      },
      set revealedMessage(value) {
        revealed.set(value);
      },
      history: {
        get olderError() {
          return untracked(run.older.error);
        },
      },
      transcript,
      revealHistoryRetry: () => transcript.scrollToOffset(0),
      openReplyMessage: (id, url) => untracked(() => open(id, url)),
      onSidebarPanelOpened: (slot) => panels.onSidebarPanelOpened(slot),
      awaitDomCommit,
    };
    try {
      const { revealOriginalMessage } = await retryControlUiImport(
        () => import("@ui/pages/chat/reveal-original-message.ts"),
      );
      await revealOriginalMessage(
        // SAFETY: RevealTarget names every member that the function reads. Its parameter is the
        // class of the Solid pane, whose protected members no other object can have.
        target as unknown as ChatPaneReplyNavigation,
        host,
        messageId,
        route,
        isCurrent,
        () => run.older.loadForNavigation(),
      );
    } finally {
      if (untracked(navigation) === current) {
        navigation.set(null);
      }
    }
  };
  inject(DestroyRef).onDestroy(() => navigation.set(null));

  const openMessage = (messageId: string) => untracked(() => open(messageId));
  return {
    open: (messageId, route) => untracked(() => open(messageId, route)),
    access: computed(() => {
      if (parseCatalogSessionKey(host.sessionKey)) {
        return undefined;
      }
      const current = navigation();
      const found = revealed();
      return {
        revision: replies().revision,
        navigationId:
          current && areUiSessionKeysEquivalent(current.sessionKey, host.sessionKey)
            ? current.messageId
            : null,
        revealedMessageKeys: found?.sessionId === host.currentSessionId ? found?.keys : undefined,
        read,
        status,
        open: openMessage,
      };
    }),
    retire() {
      revealed.set(undefined);
      retired.update((value) => value + 1);
    },
  };
}
