import { signal, untracked, type Signal } from "@angular/core";
import type { SessionTypingEvent } from "@openclaw/gateway-protocol";
import { projectPresencePayload } from "@ui/lib/presence-users.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import {
  resolveUiConversationIdentity,
  scopedSessionArtifactKey,
  uiSessionEventMatches,
} from "@ui/lib/sessions/session-key.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import {
  typingActorIdForSessionMessage,
  typingDraftPreview,
  type ChatTypingActorState,
  type ChatTypingActorView,
  type ChatTypingOverflow,
} from "@ui/pages/chat/chat-typing-presence.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { sessionEventHost } from "./pane-parts";

const ACTIVE_MS = 2_500;
const DRAFT_ACTIVE_MS = 10_000;
const DRAFT_IDLE_MS = 30_000;
const DRAFT_EXIT_MS = 300;
const PREVIEW_INTERVAL_MS = 250;
const PREVIEWS_SHOWN = 2;
const ACTORS_SHOWN = 7;

export interface SessionTyping {
  readonly views: Signal<readonly ChatTypingActorView[]>;
  readonly overflow: Signal<ChatTypingOverflow | undefined>;
  handleEvent(event: SessionTypingEvent): void;
  /** The author of a message that arrived is done typing. */
  handleMessage(payload: unknown): void;
  /** Removes who no longer watches the session. */
  prune(): void;
  /** Forgets who types, and what this user was about to announce. */
  clear(): void;
  /** Announces what this user types, at most every 250 ms. */
  send(typing: boolean, preview?: string, cursor?: number): void;
}

/** Who else types in the session, with what they typed so far. */
export function createSessionTyping(
  core: PaneCore,
  hasMultipleIdentities: Signal<boolean>,
): SessionTyping {
  const { host } = core;
  const views = signal<readonly ChatTypingActorView[]>([], {
    equal: (previous, next) =>
      previous.length === next.length &&
      previous.every((view, index) => {
        const other = next[index]!;
        return (
          view.id === other.id &&
          view.label === other.label &&
          view.preview === other.preview &&
          view.cursor === other.cursor &&
          view.paused === other.paused &&
          view.exitDurationMs === other.exitDurationMs
        );
      }),
  });
  const overflow = signal<ChatTypingOverflow | undefined>(undefined, {
    equal: (previous, next) => previous?.several === next?.several,
  });
  const actors = new Map<string, ChatTypingActorState>();
  const timers = new Map<string, number>();
  /** Typed a moment ago; the others only have an unfinished draft. */
  const activeIds = new Set<string>();
  let sendTimer: number | undefined;
  let sentAt: number | undefined;
  let pendingSend: (() => void) | undefined;

  const isShared = () => untracked(hasMultipleIdentities);

  const present = () => {
    const next: ChatTypingActorView[] = [];
    for (const [id, actor] of actors) {
      const { label, preview, cursor, paused, exitDurationMs } = actor;
      next.push({
        id,
        label,
        ...(preview ? { preview } : {}),
        ...(cursor !== undefined ? { cursor } : {}),
        ...(paused ? { paused: true } : {}),
        ...(exitDurationMs !== undefined ? { exitDurationMs } : {}),
      });
      if (next.length === PREVIEWS_SHOWN) {
        break;
      }
    }
    const withPreview = new Set(next.map((view) => view.id));
    let others = 0;
    for (const id of activeIds) {
      const actor = actors.get(id);
      if (!actor || withPreview.has(id)) {
        continue;
      }
      others += 1;
      if (next.length < ACTORS_SHOWN) {
        next.push({ id, label: actor.label });
      }
    }
    views.set(next);
    overflow.set(others > ACTORS_SHOWN - PREVIEWS_SHOWN ? { several: true } : undefined);
  };

  const remove = (id: string) => {
    activeIds.delete(id);
    window.clearTimeout(timers.get(id));
    timers.delete(id);
    return actors.delete(id);
  };

  const cancelSend = () => {
    window.clearTimeout(sendTimer);
    sendTimer = undefined;
    sentAt = undefined;
    pendingSend = undefined;
  };

  /** Marks a draft as paused, then as leaving, then removes it. */
  const advance = (id: string, actor: ChatTypingActorState, idleDeadline: number) => {
    if (actors.get(id) !== actor) {
      return;
    }
    timers.delete(id);
    const now = Date.now();
    const remaining = idleDeadline - now;
    if (!actor.preview || remaining <= 0) {
      remove(id);
      for (const [peerId, peer] of actors) {
        if (peer.retireAt <= now) {
          remove(peerId);
        }
      }
    } else {
      if (!actor.paused) {
        for (const peerId of activeIds) {
          const peer = actors.get(peerId);
          if (peer?.preview && peer.retireAt - DRAFT_IDLE_MS + DRAFT_ACTIVE_MS <= now) {
            peer.paused = true;
            activeIds.delete(peerId);
          }
        }
      }
      const untilExit = remaining - DRAFT_EXIT_MS;
      if (untilExit <= 0) {
        actor.exitDurationMs = remaining;
      }
      timers.set(
        id,
        window.setTimeout(
          () => advance(id, actor, idleDeadline),
          untilExit > 0 ? untilExit : remaining,
        ),
      );
    }
    present();
  };

  return {
    views: views.asReadonly(),
    overflow: overflow.asReadonly(),
    handleEvent: (event) => {
      const { id, label } = event.actor;
      if (
        !isShared() ||
        id === core.context.gateway.snapshot.selfUser?.id ||
        selectedChatSessionRow(host)?.sessionId !== event.sessionId ||
        !uiSessionEventMatches(sessionEventHost(core), event.sessionKey, event.agentId)
      ) {
        return;
      }
      window.clearTimeout(timers.get(id));
      timers.delete(id);
      if (!event.typing) {
        remove(id);
        present();
        return;
      }
      const now = Date.now();
      const idleDeadline = now + DRAFT_IDLE_MS;
      const activeMs = event.preview ? DRAFT_ACTIVE_MS : ACTIVE_MS;
      const actor: ChatTypingActorState = {
        label: label ?? id,
        retireAt: event.preview ? idleDeadline : now + activeMs,
        ...(event.preview ? { preview: event.preview, cursor: event.cursor } : {}),
      };
      activeIds.add(id);
      actors.set(id, actor);
      timers.set(
        id,
        window.setTimeout(() => advance(id, actor, idleDeadline), activeMs),
      );
      present();
    },
    handleMessage: (payload) => {
      const id = typingActorIdForSessionMessage(payload, sessionEventHost(core));
      if (id && remove(id)) {
        present();
      }
    },
    prune: () => {
      if (actors.size === 0) {
        return;
      }
      const conversation = resolveUiConversationIdentity(host, host.sessionKey);
      const watched = scopedSessionArtifactKey(conversation.sessionKey, conversation.agentId);
      const viewers = new Set(
        projectPresencePayload(untracked(core.presence)).users.flatMap((user) =>
          user.identity?.type === "profile" && user.watchedSessions.includes(watched)
            ? [user.identity.id]
            : [],
        ),
      );
      const gone = [...actors.keys()].filter((id) => !viewers.has(id));
      gone.forEach(remove);
      if (gone.length > 0) {
        present();
      }
    },
    clear: () => {
      cancelSend();
      for (const id of [...actors.keys()]) {
        remove(id);
      }
      activeIds.clear();
      present();
    },
    send: (typing, preview, cursor) => {
      const scope = core.captureConnectionScope();
      const row = selectedChatSessionRow(host);
      if (!scope || !row?.sessionId || !isShared()) {
        cancelSend();
        return;
      }
      const { sessionKey } = host;
      const { sessionId, sharingRole, visibility } = row;
      const announce = () => {
        const current = selectedChatSessionRow(host);
        if (
          !core.isConnectionScopeCurrent(scope) ||
          host.sessionKey !== sessionKey ||
          current?.sessionId !== sessionId ||
          current.sharingRole !== sharingRole ||
          current.visibility !== visibility ||
          !isShared()
        ) {
          return;
        }
        sentAt = typing ? Date.now() : undefined;
        void scope.client
          .request("session.typing", {
            sessionKey,
            sessionId,
            typing,
            ...(typing && preview ? typingDraftPreview(preview, cursor) : undefined),
            ...scopedAgentParamsForSession(host, sessionKey),
          })
          .catch(() => undefined);
      };
      const delay =
        typing && sentAt !== undefined ? PREVIEW_INTERVAL_MS - (Date.now() - sentAt) : 0;
      if (delay <= 0) {
        cancelSend();
        announce();
        return;
      }
      pendingSend = announce;
      sendTimer ??= window.setTimeout(() => {
        const next = pendingSend;
        sendTimer = undefined;
        pendingSend = undefined;
        next?.();
      }, delay);
    },
  };
}
