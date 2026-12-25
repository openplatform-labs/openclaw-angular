import { computed, effect, linkedSignal, untracked, type Signal } from "@angular/core";
import type { ProgressCard, ProgressCardGetParams } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { SessionProgressCardRefreshAction } from "@ui/components/session-progress-card.ts";
import { t } from "@ui/i18n/index.ts";
import {
  readSessionProgressCard,
  sessionProgressCardsForGateway,
} from "@ui/lib/session-progress-cards.ts";
import { resolveUiSelectedSessionAgentId } from "@ui/lib/sessions/session-key.ts";
import { showToast } from "@ui/lib/toast.ts";
import { captureProgressActions } from "@ui/pages/chat/chat-pane-progress-actions.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore, PaneProgressCard } from "../../../chat/contracts/pane-core";
import { storeSignal } from "../../../core/state/store-signal";
import {
  cacheChatSessionSnapshot,
  readChatSessionSnapshot,
} from "../platform/session-message-cache";
import type { PaneConnection } from "./pane-connection";
import type { PaneHydration } from "./pane-hydration";
import type { PanePresentation } from "./pane-presentation";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

/** A card with what it was read for. Another gateway, account or session never inherits it. */
export type PresentedProgressCard = PaneProgressCard & {
  readonly gatewayScope: object;
  readonly client: ChatPageHost["client"];
};

export type PaneProgressActions = ReturnType<typeof captureProgressActions>;

/** The task progress of the session: beside the composer and in the details. */
export interface PaneProgress {
  readonly details: Signal<PresentedProgressCard | null>;
  readonly detailsLoading: Signal<boolean>;
  readonly error: PaneCore["detailsProgressCardError"];
  readonly shown: Signal<boolean>;
  /** Beside the composer: null when the reader switched it off, or put this card away. */
  readonly card: Signal<PresentedProgressCard | null>;
  readonly loading: Signal<boolean>;
  /** Puts a card away until it changes. `card` is the one that the reader saw. */
  hide(rendered: PresentedProgressCard, card: ProgressCard): void;
  actions(canWrite: boolean): PaneProgressActions;
  /** Undefined without a connection. */
  readonly refresh: Signal<SessionProgressCardRefreshAction | undefined>;
  /** What was known of the card before this connection. */
  hydrate(target: ProgressCardGetParams, card: ProgressCard | null): void;
  invalidate(): void;
}

/** Port of the progress card part of chat-pane-retained-presentation.ts. */
export function createPaneProgress(options: {
  context: ApplicationContext;
  state: PaneState;
  connection: PaneConnection;
  facts: PaneSessionFacts;
  hydration: PaneHydration;
  presentation: PanePresentation;
}): PaneProgress {
  const { context, connection, facts, hydration, presentation } = options;
  const { host, run, presented, alive, ownsSnapshot } = options.state;
  const { gateway } = context;
  const store = sessionProgressCardsForGateway(gateway);
  const published = storeSignal(store, () => undefined);
  const scope = computed(() => {
    facts.gateway();
    return gatewayPresentationScope(gateway);
  });

  const target = computed(
    () =>
      presented() &&
      presentation.documentVisible() &&
      !facts.archived() &&
      !facts.catalog() &&
      (facts.transcriptReady() || Boolean(host.currentSessionId) || facts.historyAccepted())
        ? facts.resolveChatReadTarget()
        : undefined,
    {
      equal: (left, right) =>
        left?.sessionKey === right?.sessionKey && left?.agentId === right?.agentId,
    },
  );
  const progress = computed(() => {
    published();
    return readSessionProgressCard(store, target());
  });

  const cache = (watched: ProgressCardGetParams) => {
    const card = store.get(watched, "saved");
    if (card === undefined || !ownsSnapshot(watched)) {
      return;
    }
    const snapshot = readChatSessionSnapshot(host.chatMessagesBySession, host, watched);
    if (snapshot && snapshot.progressCard !== card) {
      cacheChatSessionSnapshot(host.chatMessagesBySession, host, watched, {
        ...snapshot,
        progressCard: card,
      });
    }
  };
  effect((onCleanup) => {
    const watched = target();
    const { client, hello } = facts.gateway();
    // Read here, so that the end of a restored reply starts the read that waited for it.
    hydration.detailsDeferred();
    if (!watched) {
      return;
    }
    untracked(() => {
      const owner = {};
      const admitAutomaticRead = () =>
        untracked(() => {
          const current = target();
          return (
            alive() &&
            !hydration.detailsDeferred() &&
            gateway.snapshot.client === client &&
            gateway.snapshot.hello === hello &&
            current?.sessionKey === watched.sessionKey &&
            current?.agentId === watched.agentId
          );
        });
      const save = () => {
        if (admitAutomaticRead()) {
          cache(watched);
        }
      };
      const stop = store.subscribe(save);
      store.watch(owner, [watched], { admitAutomaticRead });
      save();
      onCleanup(() => {
        store.unwatch(owner);
        stop();
      });
    });
  });

  const owner = computed(() => ({
    gatewayScope: scope(),
    client: host.client,
    sessionKey: host.sessionKey,
    sessionId: host.currentSessionId,
    agentId: resolveUiSelectedSessionAgentId(host),
  }));
  // While a card is read again, the last one of the same session stays on screen.
  const details = linkedSignal<PresentedProgressCard | null, PresentedProgressCard | null>({
    source: () => null,
    computation: (_source, previous) => {
      if (!presented() || facts.archived() || facts.catalog()) {
        return null;
      }
      const current = owner();
      const { card, lifetime, loading } = progress();
      const readTarget = facts.resolveChatReadTarget();
      if (card && readTarget && (card.markdown?.trim() || card.steps?.length)) {
        return {
          ...current,
          card,
          lifetime,
          identity: JSON.stringify([readTarget.agentId ?? null, readTarget.sessionKey]),
        };
      }
      const retained = previous?.value;
      return loading &&
        retained &&
        facts.historyAccepted() &&
        retained.gatewayScope === current.gatewayScope &&
        retained.client === current.client &&
        retained.sessionKey === current.sessionKey &&
        retained.sessionId === current.sessionId &&
        retained.agentId === current.agentId
        ? retained
        : null;
    },
    equal: (left, right) =>
      left === right ||
      (left !== null &&
        right !== null &&
        left.card === right.card &&
        left.lifetime === right.lifetime &&
        left.identity === right.identity &&
        left.sessionId === right.sessionId &&
        left.client === right.client &&
        left.gatewayScope === right.gatewayScope),
  });

  const awaitsFirstCard = () => {
    const { phase } = facts.gateway();
    if (facts.archived() || facts.catalog() || run.load().phase === "failed") {
      return false;
    }
    return (
      phase === "connecting" ||
      phase === "starting" ||
      (host.connected &&
        (!presented() ||
          !presentation.documentVisible() ||
          (!facts.transcriptReady() && !facts.historyAccepted()) ||
          Boolean(target() && !progress().error)))
    );
  };
  // Once a session was ready, a later read never brings the placeholder back.
  const initial = linkedSignal<string, { sessionKey: string; ready: boolean; loading: boolean }>({
    source: () => host.sessionKey,
    computation: (sessionKey, previous) => {
      const ready = previous?.value.sessionKey === sessionKey && previous.value.ready;
      if (ready || !progress().loading) {
        return { sessionKey, ready, loading: false };
      }
      const loading = awaitsFirstCard();
      return { sessionKey, ready: !loading, loading };
    },
    equal: (left, right) =>
      left.sessionKey === right.sessionKey &&
      left.ready === right.ready &&
      left.loading === right.loading,
  });

  const shown = computed(() => host.settings.chatShowTaskProgress !== false);
  /** Cards that were put away, of this gateway and account only. */
  const hidden = linkedSignal<
    object,
    ReadonlyMap<string, { lifetime: object | undefined; revision: number }>
  >({ source: scope, computation: () => new Map() });
  const card = computed(() => {
    const current = shown() ? details() : null;
    const away = current && hidden().get(current.identity);
    if (!current || !away) {
      return current;
    }
    const same = away.lifetime
      ? away.lifetime === current.lifetime
      : away.revision === current.card.revision;
    return same ? null : current;
  });

  const refreshState = computed(() => progress().refreshState);
  const refresh = computed((): SessionProgressCardRefreshAction | undefined => {
    facts.gateway();
    const captured = connection.captureConnectionScope();
    if (!captured) {
      return undefined;
    }
    const { sessionKey, currentSessionId } = host;
    const agentId = resolveChatAgentId(host);
    return {
      state: refreshState(),
      onRefresh: (shownCard) =>
        untracked(() => {
          const current = target();
          if (
            current &&
            connection.isConnectionScopeCurrent(captured) &&
            host.sessionKey === sessionKey &&
            host.currentSessionId === currentSessionId &&
            resolveChatAgentId(host) === agentId
          ) {
            store.refresh(current, shownCard);
          }
        }),
    };
  });

  return {
    details: details.asReadonly(),
    detailsLoading: computed(() => initial().loading),
    error: computed(() => progress().error),
    shown,
    card,
    loading: computed(() => shown() && initial().loading),
    refresh,
    hide: (rendered, seen) =>
      untracked(() => {
        const current = card();
        if (
          current &&
          rendered.card === seen &&
          current.gatewayScope === rendered.gatewayScope &&
          current.client === rendered.client &&
          current.identity === rendered.identity &&
          current.sessionId === rendered.sessionId &&
          current.lifetime === rendered.lifetime &&
          current.card.revision === seen.revision
        ) {
          hidden.update((cards) =>
            new Map(cards).set(current.identity, {
              lifetime: current.lifetime,
              revision: seen.revision,
            }),
          );
        }
      }),
    actions: (canWrite) =>
      captureProgressActions(
        {
          state: () => host,
          isConnected: alive,
          presented: () => untracked(presented),
          gateway: () => gateway,
          currentCard: () => untracked(details)?.card,
          clearSaved: (saved) => {
            const current = untracked(target);
            if (current) {
              void store.dismiss(current, saved).catch(() =>
                showToast({
                  severity: "error",
                  message: t("sessionProgressCard.clearFailed"),
                }),
              );
            }
          },
          openSettings: () =>
            context.navigate("appearance", {
              search: "?from=task-progress",
              hash: "#local.chatShowTaskProgress",
            }),
        },
        canWrite,
      ),
    hydrate: (current, saved) => store.hydrate(current, saved),
    invalidate: () =>
      untracked(() => {
        const current = facts.resolveChatReadTarget();
        if (current) {
          store.invalidate(current);
        }
      }),
  };
}
