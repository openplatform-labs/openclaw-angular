import { computed, linkedSignal, untracked, type Signal } from "@angular/core";
import { readDeletedSessionStartup } from "@ui/app/deleted-session-startup.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { areUiSessionKeysEquivalent, parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import type { PaneSessionChangeOptions } from "@ui/pages/chat/chat-pane-shared.ts";
import { routeDraft } from "@ui/pages/chat/route-draft.ts";
import type { SessionChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import type { ChatPaneInputs, ChatPaneViewport } from "../../../chat/contracts";
import { sessionOwnerKey, type ChatPagePane } from "./chat-page-snapshot";

export type ChatPaneSession = ReturnType<typeof createChatPaneSession>;

/**
 * One session that a split pane shows or retains. Create it in the component of a session slot,
 * which must be built anew for another session key.
 */
export function createChatPaneSession(options: Signal<ChatPagePane>, sessionKey: Signal<string>) {
  const { chatSubmissions } = untracked(options).context;
  const creations = projectSource(chatSubmissions, {
    read: (owner) => owner,
    subscribe: (owner, notify) => owner.subscribeCreate(notify),
    equality: "revision",
  });

  /** The session its split pane shows now. The others are mounted and hidden. */
  const visible = computed(() => {
    const shown = options().pane.sessionKey;
    // Both are empty while the route has no session yet.
    return sessionKey() === shown || areUiSessionKeysEquivalent(sessionKey(), shown);
  });
  const active = computed(() => options().active && visible());
  const presented = computed(
    () => options().presented && visible() && (!options().narrow || options().active),
  );

  const routeData = computed(() => {
    const { data } = options();
    return data && areUiSessionKeysEquivalent(sessionKey(), data.sessionKey) ? data : undefined;
  });
  /** What the route last said about this session. It stays while another one is open. */
  const retainedRoute = linkedSignal<
    SessionChatRouteData | undefined,
    SessionChatRouteData | undefined
  >({ source: routeData, computation: (data, previous) => data ?? previous?.value });
  const routeLoadingSkeleton = linkedSignal<boolean | undefined, boolean>({
    source: () => routeData()?.routeLoadingSkeleton,
    computation: (skeleton, previous) => skeleton ?? previous?.value ?? false,
  });
  const draft = computed(() =>
    active()
      ? routeDraft(options().data ?? null, options().consumedDraftData, sessionKey())
      : undefined,
  );

  /** The session does not exist yet, or no longer. The page shows its creation in place of a pane. */
  const pending = computed(() => {
    creations.read();
    const { context } = options();
    return (
      routeData()?.creation?.admitted === false ||
      context.chatSubmissions.creationFor(sessionKey())?.admitted === false ||
      readDeletedSessionStartup(context, sessionKey()) !== null
    );
  });

  const viewport = computed<ChatPaneViewport>(
    () => {
      const { narrow, mergedChrome, navDrawerOpen, gatewayStatus, onOpenSplitView } = options();
      return {
        narrow,
        mergedChrome: mergedChrome && active(),
        navDrawerOpen: navDrawerOpen && active(),
        gatewayStatus: active() ? gatewayStatus : null,
        onOpenSplitView,
      };
    },
    { equal: sameViewport },
  );
  const onPaneSessionChange = (
    paneId: string,
    next: string,
    change?: PaneSessionChangeOptions,
  ): boolean => untracked(options).onPaneSessionChange(paneId, untracked(sessionKey), next, change);

  const inputs = computed<ChatPaneInputs>(() => {
    const page = options();
    const key = sessionKey();
    const route = retainedRoute();
    const { id: paneId } = page.pane;
    return {
      paneId,
      presentationId: JSON.stringify([paneId, key]),
      paneLabel: t("chat.splitView.panePosition", {
        column: String(page.position.column),
        row: String(page.position.row),
        pane: paneId,
      }),
      sessionKey: key,
      agentId: page.splitMode ? parseAgentSessionKey(key)?.agentId : undefined,
      catalogProfileRelation: route?.catalogProfileRelation,
      inputRegion: "page",
      compact: false,
      viewport: viewport(),
      onboarding: page.onboarding,
      active: active(),
      presented: presented(),
      visuallyPresented: presented(),
      routeLoadingSkeleton: routeLoadingSkeleton(),
      routeResolutionPending: route?.sessionResolutionFromCache !== undefined,
      routeFace: route?.face,
      routeMessageId: active() ? routeData()?.messageId : undefined,
      dashboardExpanded: route?.dashboardExpanded === true,
      draft: draft(),
      focusComposer: page.draftFocus.shouldFocusPane(active(), draft(), key, page.data),
      ownsRouteComposer: active() && routeData() !== undefined,
      chatMessagesBySession: page.chatMessagesBySession,
      sessionSnapshotStore: page.sessionSnapshotStore,
      onFaceChange: page.onFaceChange,
      onFocusPane: page.onFocusPane,
      onPaneSessionChange,
      onSessionDeleted: page.onSessionDeleted,
      onSplitDown: page.onSplitDown,
      onSplitRight: page.onSplitRight,
      onClosePane: page.onClosePane,
    };
  });

  return {
    /** For the element of the pane or of the pending creation: `aria-hidden` and `inert`. */
    presented,
    active,
    visible,
    pending,
    inputs,
    /**
     * The first two are hooks: ChatPageRetainedSessions sets `--visible` itself for a preview, and
     * ui/src looks panes up by them.
     */
    classes: computed(() => ({
      "chat-pane-cache__pane--visible": visible(),
      "chat-pane-cache__pane--active": active(),
      "chat-split-view__pane": options().splitMode,
    })),
    /** `data-mcp-app-owner-key` of the pane. */
    mcpAppOwnerKey: computed(() => sessionOwnerKey(options().ownerKey, sessionKey())),
  };
}

function sameViewport(previous: ChatPaneViewport, next: ChatPaneViewport): boolean {
  return (
    previous.narrow === next.narrow &&
    previous.mergedChrome === next.mergedChrome &&
    previous.navDrawerOpen === next.navDrawerOpen &&
    previous.gatewayStatus === next.gatewayStatus &&
    previous.onOpenSplitView === next.onOpenSplitView
  );
}
