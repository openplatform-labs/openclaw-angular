import {
  afterNextRender,
  afterRenderEffect,
  computed,
  DestroyRef,
  inject,
  untracked,
  type Signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { mergeChatPageChrome, mobileNavLayoutMediaQuery } from "@ui/app/mobile-nav-layout.ts";
import { nativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { createMcpAppUnmountGate } from "@ui/components/mcp-app-unmount.ts";
import { UI_COMMAND_EVENT, type UiCommandDetail } from "@ui/components/panel-toggle-contract.ts";
import type { BoardFace } from "@ui/lib/board/settings.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import {
  areUiSessionKeysEquivalent,
  isUiGlobalSessionKey,
  resolveUiGlobalAliasAgentId,
} from "@ui/lib/sessions/session-key.ts";
import { registerSessionSplitHost } from "@ui/lib/sessions/session-split-host.ts";
import { stillOwnsCanonicalLocation } from "@ui/pages/chat/chat-canonical-location.ts";
import { ChatPageCloseFocus } from "@ui/pages/chat/chat-page-close-focus.ts";
import {
  navigateChatPage,
  ownedChatPaneRouteData,
  ownedChatPaneSessionKey,
  sameChatPaneRoute,
} from "@ui/pages/chat/chat-page-navigation.ts";
import { ChatPageRetainedSessions } from "@ui/pages/chat/chat-page-retained-sessions.ts";
import { resumeStagedPanes } from "@ui/pages/chat/chat-pane-attachment-handoff.ts";
import { chatPanesWithin } from "@ui/pages/chat/chat-pane-elements.ts";
import type { PaneSessionChangeOptions } from "@ui/pages/chat/chat-pane-shared.ts";
import { bindChatPageSession } from "@ui/pages/chat/chat-state-route.ts";
import { RouteDraftComposerFocus } from "@ui/pages/chat/route-draft-focus-handoff.ts";
import { locationWithoutDraft } from "@ui/pages/chat/route-draft.ts";
import type { SessionChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import type { SplitDropZone } from "@ui/pages/chat/split-drop-zone.ts";
import type {
  ChatSplitLayout,
  ChatSplitPane,
  SplitPaneSource,
} from "@ui/pages/chat/split-layout-types.ts";
import {
  applyUiCommandToSplitLayout,
  closePane,
  findPane,
  insertPane,
  panesOf,
  resizeColumns,
  resizePanes,
  setActivePane,
  setPaneSession,
  singlePaneLayout,
} from "@ui/pages/chat/split-layout.ts";
import { ChatSnapshotCache, projectChatFields } from "../platform";
import {
  chatPagePaneOwnerKeys,
  createChatPageSnapshot,
  type ChatPageSnapshot,
} from "./chat-page-snapshot";
import { createChatPageDropIndicator, type DropIndicator } from "./drop-indicator";
import { createSessionPrefetch } from "./session-prefetch";
import { createChatViewerPresence } from "./viewer-presence";

const NARROW_MEDIA_QUERY = "(max-width: 1099px)";

export type ChatPageInputs = {
  /** The session of the route, also while the page is hidden. Undefined until it is known. */
  readonly data: Signal<SessionChatRouteData | undefined>;
  /** False while another page is shown. */
  readonly presented: Signal<boolean>;
  readonly navDrawerOpen: Signal<boolean>;
  readonly gatewayStatus: Signal<GatewayStatusProps | null>;
};

export type ChatPageState = {
  /** The panes to draw. The previous value stays while MCP apps of a closing pane shut down. */
  readonly snapshot: Signal<ChatPageSnapshot>;
  /** Where a dragged session would go. */
  readonly indicator: Signal<DropIndicator | null>;
  readonly sessionSplitAvailable: () => boolean;
};

type ChatPageFields = {
  splitLayout: ChatSplitLayout | undefined;
  narrow: boolean;
  webNavigation: boolean;
  mounted: boolean;
  consumedDraftData: SessionChatRouteData | null;
  classicColumnId: string;
  classicPaneId: string;
};

/**
 * Panes of the chat page: split layout, retained sessions, and what the address and the panes tell
 * each other. `host` is the page element that contains the panes.
 *
 * Call it in the injection context of the page component, which provides ChatSnapshotCache. The
 * inputs are read at once, so required inputs of a component are too early in its constructor.
 *
 * Source: ui/src/pages/chat/chat-page-state.ts. Effects of a render run in a microtask after it,
 * when the elements of the panes are there.
 */
export function createChatPageState(
  host: HTMLElement,
  inputs: ChatPageInputs,
  context: ApplicationContext,
): ChatPageState {
  const destroyRef = inject(DestroyRef);
  const { messages: messageCache, store: snapshotStore } = inject(ChatSnapshotCache);
  const { data, presented } = inputs;
  const nativeConversation = nativeEmbedHost()?.surface === "conversation";
  const mediaQuery = window.matchMedia(NARROW_MEDIA_QUERY);
  const mobileNavMediaQuery = window.matchMedia(mobileNavLayoutMediaQuery());
  const state = projectChatFields<ChatPageFields>({
    splitLayout: nativeConversation ? undefined : loadSettings().chatSplitLayout,
    narrow: mediaQuery.matches,
    webNavigation: mobileNavMediaQuery.matches && !nativeConversation,
    mounted: host.isConnected,
    consumedDraftData: null,
    classicColumnId: "c1",
    classicPaneId: "p1",
  });

  let disposed = false;
  let wasConversationPresented = false;
  let routeHref = window.location.href;
  /** The route when the active pane was left without a session. Another one binds the pane. */
  let unboundRoute: SessionChatRouteData | undefined;
  let processedRouteData: SessionChatRouteData | undefined;
  /** Where a pane whose session is being created was split off. */
  const draftSources = new Map<string, SplitPaneSource>();

  const draftFocus = new RouteDraftComposerFocus(host);
  const closeFocus = new ChatPageCloseFocus(host);
  const mcpAppUnmountGate = createMcpAppUnmountGate<ChatPageSnapshot>();
  const viewerPresence = createChatViewerPresence(destroyRef);
  const retainedSessions = new ChatPageRetainedSessions(host, {
    context: () => context,
    presented: conversationPresented,
    routeHref: () => routeHref,
    layout: () => state.splitLayout ?? classicLayout(),
    narrow: () => state.narrow,
    selectReplacement: (paneId, sourceSessionKey, sessionKey) =>
      handlePaneSessionChange(paneId, sourceSessionKey, sessionKey),
    adoptNavigation: adoptPaneNavigation,
    warmSnapshot: (sessionKey, agentId) => prefetch.warm(sessionKey, agentId),
  });
  const sessionDrop = createChatPageDropIndicator(
    host,
    { basePath: () => context.basePath, sessionSplitAvailable, applySessionDrop },
    destroyRef,
  );
  const prefetch = createSessionPrefetch(
    host,
    messageCache,
    snapshotStore,
    () => context,
    destroyRef,
  );

  function conversationPresented(): boolean {
    const presentation = context.nativeConversation?.presentation;
    return presented() && (!presentation || presentation.visible);
  }

  /** The session of the route is still being created. */
  function pendingCreate(): boolean {
    return data()?.creation?.admitted === false;
  }

  function sessionSplitAvailable(): boolean {
    return (
      presented() &&
      !pendingCreate() &&
      !state.narrow &&
      !nativeConversation &&
      Boolean(data()?.sessionKey.trim())
    );
  }

  /** The route's session under the key that panes use: a global one belongs to its agent. */
  function ownedRouteData(): SessionChatRouteData | undefined {
    const route = data();
    return route && ownedChatPaneRouteData(context, route);
  }

  function paneData(): SessionChatRouteData | undefined {
    return state.splitLayout && !pendingCreate() ? ownedRouteData() : data();
  }

  function classicLayout(sessionKey = data()?.sessionKey.trim() ?? ""): ChatSplitLayout {
    return singlePaneLayout(state.classicColumnId, state.classicPaneId, sessionKey);
  }

  /** A saved layout can have a single pane left. It counts as no split once it has a session. */
  function singleBoundPane(): ChatSplitPane | undefined {
    const panes = state.splitLayout ? panesOf(state.splitLayout) : [];
    const pane = panes.length === 1 ? panes[0] : undefined;
    return pane && !retainedSessions.unboundPaneIds.has(pane.id) ? pane : undefined;
  }

  function routeLayout(): ChatSplitLayout {
    const { splitLayout } = state;
    if (!splitLayout) {
      return classicLayout();
    }
    // The layout takes over a new session after the render, but its pane must not wait for that.
    const created =
      data()?.creation?.admitted && data() !== processedRouteData ? paneData() : undefined;
    return created
      ? setPaneSession(splitLayout, splitLayout.activePaneId, created.sessionKey)
      : splitLayout;
  }

  // Address

  function updateRoute(
    sessionKey: string,
    replace = false,
    explicitFace?: BoardFace,
    agentId?: string,
  ): void {
    if (presented()) {
      navigateChatPage(context, data(), sessionKey, replace, explicitFace, agentId);
    }
  }

  function updateRouteToPane(pane: ChatSplitPane): void {
    if (paneCreating(pane)) {
      return;
    }
    if (retainedSessions.unboundPaneIds.has(pane.id)) {
      retainedSessions.capturePendingNavigation();
      unboundRoute = paneData();
      return;
    }
    unboundRoute = undefined;
    const mounted = retainedSessions.findPane(pane.id, pane.sessionKey);
    updateRoute(pane.sessionKey, true, mounted?.captureNavigationFace?.());
  }

  /** True when the address was replaced. The page renders again for the new one. */
  function followCanonicalLocation(route: SessionChatRouteData): boolean {
    const replaceWith = (location: NonNullable<SessionChatRouteData["canonicalLocation"]>) => {
      const consumed = state.consumedDraftData === route;
      if (!stillOwnsCanonicalLocation(route.canonicalLocationSource, consumed)) {
        return false;
      }
      context.replace(route.face ?? "chat", consumed ? locationWithoutDraft(location) : location);
      return true;
    };
    if (route.canonicalLocation && replaceWith(route.canonicalLocation)) {
      return true;
    }
    void route.canonicalLocationReady?.then((location) => {
      if (location && !disposed && presented() && paneData() === route) {
        replaceWith(location);
      }
    });
    return false;
  }

  /** The active pane shows the session of the route. */
  function syncRouteToActivePane(): void {
    const layout = state.splitLayout;
    const route = paneData();
    const sessionKey = route?.sessionKey.trim();
    if (!layout || !sessionKey || pendingCreate()) {
      return;
    }
    const activePane = findPane(layout, layout.activePaneId)?.pane;
    if (!activePane || activePane.sessionKey === sessionKey) {
      return;
    }
    if (paneCreating(activePane)) {
      showRouteBesideCreation(layout, activePane, sessionKey);
      return;
    }
    if (retainedSessions.unboundPaneIds.has(activePane.id)) {
      if (retainedSessions.wasPendingAtFocus()) {
        unboundRoute = route;
      }
      if (sameChatPaneRoute(context, unboundRoute, route)) {
        return;
      }
    }
    retainedSessions.bindPane(activePane.id);
    persistLayout(setPaneSession(layout, activePane.id, sessionKey));
  }

  function showRouteBesideCreation(
    layout: ChatSplitLayout,
    creating: ChatSplitPane,
    sessionKey: string,
  ): void {
    const routed = panesOf(layout).find((pane) =>
      areUiSessionKeysEquivalent(pane.sessionKey, sessionKey),
    );
    if (routed) {
      persistLayout(setActivePane(layout, routed.id));
      return;
    }
    const target =
      findPane(layout, draftSources.get(creating.id)?.paneId ?? "")?.pane ??
      panesOf(layout).find((pane) => !paneCreating(pane));
    if (target) {
      retainedSessions.bindPane(target.id);
      persistLayout(setActivePane(setPaneSession(layout, target.id, sessionKey), target.id));
    } else {
      persistLayout(insertPane(layout, creating.id, sessionKey, "left"));
    }
  }

  /** The rest of the application follows the session of the active pane. */
  function syncRouteBindings(agentId = data()?.agentId): void {
    if (!presented() || pendingCreate()) {
      return;
    }
    const activePane =
      state.splitLayout && findPane(state.splitLayout, state.splitLayout.activePaneId)?.pane;
    const routeKey = (activePane?.sessionKey ?? data()?.sessionKey)?.trim();
    if (
      routeKey &&
      (!activePane ||
        (!retainedSessions.unboundPaneIds.has(activePane.id) && !paneCreating(activePane)))
    ) {
      bindChatPageSession(context, routeKey, agentId);
    }
  }

  // Layout

  function persistLayout(layout: ChatSplitLayout | undefined, agentId?: string): void {
    state.splitLayout = layout;
    patchSettings({
      chatSplitLayout: singleBoundPane() ? undefined : withoutCreatingPanes(layout),
    });
    syncRouteBindings(agentId);
  }

  function adoptPaneNavigation(paneId: string, sessionKey: string, agentId?: string): void {
    if (!state.splitLayout || (isUiGlobalSessionKey(sessionKey) && !agentId?.trim())) {
      return;
    }
    retainedSessions.bindPane(paneId);
    unboundRoute = undefined;
    persistLayout(
      setPaneSession(
        state.splitLayout,
        paneId,
        ownedChatPaneSessionKey(context, sessionKey, agentId),
      ),
      agentId,
    );
  }

  function paneCreating(pane: ChatSplitPane): boolean {
    return context.chatSubmissions.creationFor(pane.sessionKey)?.admitted === false;
  }

  function creatingPaneIds(layout: ChatSplitLayout | undefined): string[] {
    return (layout ? panesOf(layout) : []).filter(paneCreating).map((pane) => pane.id);
  }

  function unwatchedPaneIds(layout: ChatSplitLayout): ReadonlySet<string> {
    return new Set([...retainedSessions.unboundPaneIds, ...creatingPaneIds(layout)]);
  }

  function closeCreatingPane(layout: ChatSplitLayout, paneId: string) {
    return closePane(
      layout,
      paneId,
      retainedSessions.unboundPaneIds,
      draftSources.get(paneId) ?? {},
    );
  }

  /** The layout to save: a reload could not continue a creation. */
  function withoutCreatingPanes(layout: ChatSplitLayout | undefined): ChatSplitLayout | undefined {
    let saved = layout;
    for (const id of creatingPaneIds(layout)) {
      saved = saved && closeCreatingPane(saved, id);
    }
    if (saved && layout && saved !== layout && !findPane(saved, layout.activePaneId)) {
      const routeKey = paneData()?.sessionKey ?? "";
      const routed =
        panesOf(saved).find((pane) => areUiSessionKeysEquivalent(pane.sessionKey, routeKey)) ??
        findPane(saved, draftSources.get(layout.activePaneId)?.paneId ?? "")?.pane;
      if (routed) {
        saved = setActivePane(saved, routed.id);
      }
    }
    return saved;
  }

  function handleSplit(paneId: string, direction: "right" | "down"): void {
    const layout = state.splitLayout ?? classicLayout(ownedRouteData()?.sessionKey.trim());
    const pane = findPane(layout, paneId)?.pane;
    if (pane?.sessionKey) {
      persistLayout(insertPane(layout, paneId, pane.sessionKey, direction));
    }
  }
  const openSplitView = () => handleSplit(state.classicPaneId, "right");
  const handleSplitRight = (paneId: string) => handleSplit(paneId, "right");
  const handleSplitDown = (paneId: string) => handleSplit(paneId, "down");

  function closeSplitPane(layout: ChatSplitLayout, paneId: string, provisional = false): void {
    const single = singleBoundPane();
    if (single) {
      if (single.id === paneId && (provisional || paneCreating(single))) {
        retainedSessions.discardPane(paneId);
        persistLayout(undefined);
      }
      return;
    }
    const source = closeFocus.capture(paneId);
    const survivingPane = panesOf(layout).find((candidate) => candidate.id !== paneId);
    retainedSessions.discardPane(paneId);
    const closing = findPane(layout, paneId)?.pane;
    let next =
      closing && (provisional || paneCreating(closing))
        ? closeCreatingPane(layout, paneId)
        : closePane(layout, paneId, retainedSessions.unboundPaneIds);
    const surviving = !next && survivingPane ? findPane(layout, survivingPane.id) : null;
    if (surviving) {
      state.classicColumnId = surviving.column.id;
      state.classicPaneId = surviving.pane.id;
      const routeKey = paneData()?.sessionKey ?? "";
      if (!areUiSessionKeysEquivalent(surviving.pane.sessionKey, routeKey)) {
        // The route follows later. Until then the layout names the session.
        next = classicLayout(surviving.pane.sessionKey);
      }
    }
    persistLayout(next);
    const activePane = next ? findPane(next, next.activePaneId)?.pane : survivingPane;
    if (activePane) {
      updateRouteToPane(activePane);
      if (source) {
        closeFocus.schedule(source, activePane, next);
      }
    }
  }

  const handleClosePane = (paneId: string) => {
    if (state.splitLayout) {
      closeSplitPane(state.splitLayout, paneId);
    }
  };

  const handleFocusPane = (paneId: string, intent?: "review-edit") => {
    const layout = state.splitLayout;
    const canFocus = !pendingCreate() && (presented() || intent === "review-edit");
    if (!canFocus || !layout || layout.activePaneId === paneId) {
      return;
    }
    const pane = findPane(layout, paneId)?.pane;
    if (!pane || paneCreating(pane)) {
      return;
    }
    persistLayout(setActivePane(layout, paneId));
    updateRouteToPane(pane);
  };

  function applySessionDrop(sessionKey: string, paneId: string, zone: SplitDropZone): void {
    if (!state.splitLayout && zone === "center") {
      updateRoute(sessionKey);
      return;
    }
    const layout = state.splitLayout ?? classicLayout(ownedRouteData()?.sessionKey);
    const targetPaneId = state.splitLayout ? paneId : state.classicPaneId;
    const pane = findPane(layout, targetPaneId)?.pane;
    if (
      !pane ||
      (!state.splitLayout && !pane.sessionKey) ||
      (zone === "center" && pane.sessionKey === sessionKey)
    ) {
      return;
    }
    persistLayout(
      zone === "center"
        ? setPaneSession(setActivePane(layout, targetPaneId), targetPaneId, sessionKey)
        : insertPane(layout, targetPaneId, sessionKey, zone),
    );
    updateRoute(sessionKey, true);
  }

  // What panes ask for

  function handlePaneSessionChange(
    paneId: string,
    sourceSessionKey: string,
    sessionKey: string,
    options?: PaneSessionChangeOptions,
  ): boolean {
    let next = sessionKey.trim();
    if (!presented() || !next || window.location.href !== routeHref) {
      return false;
    }
    const layout = state.splitLayout ?? classicLayout();
    const pane = findPane(layout, paneId)?.pane;
    if (!pane || !areUiSessionKeysEquivalent(pane.sessionKey, sourceSessionKey)) {
      return false;
    }
    if (options?.splitRight) {
      if (layout.activePaneId !== paneId) {
        return false;
      }
      const parentLayout = state.splitLayout ?? classicLayout(ownedRouteData()?.sessionKey);
      return options.splitRight({
        context: () => context,
        paneId,
        sourceSessionKey,
        sessionKey: next,
        next: insertPane(parentLayout, paneId, next, "right"),
        sources: draftSources,
        layout: () => state.splitLayout,
        narrow: () => state.narrow,
        navigable: () => presented() && window.location.href === routeHref,
        routeSessionKey: () => paneData()?.sessionKey ?? "",
        persist: persistLayout,
        navigate: (key) => updateRoute(key, true),
        close: closeSplitPane,
      });
    }
    const agents = {
      agentsList: context.agents.state.agentsList,
      hello: context.gateway.snapshot.hello,
    };
    if (isUiGlobalSessionKey(next) && resolveUiGlobalAliasAgentId(agents, pane.sessionKey)) {
      next = pane.sessionKey;
    }
    if (!state.splitLayout) {
      if (areUiSessionKeysEquivalent(pane.sessionKey, next)) {
        syncRouteBindings();
      } else {
        updateRoute(next, options?.replace);
      }
      return true;
    }
    if (pane.sessionKey === next) {
      return true;
    }
    persistLayout(setPaneSession(layout, paneId, next));
    if (layout.activePaneId === paneId) {
      updateRoute(next, options?.replace);
    }
    return true;
  }

  const handlePaneFaceChange = (paneId: string, sessionKey: string, face: BoardFace) => {
    if (!presented()) {
      return;
    }
    const layout = state.splitLayout;
    const selectedKey = findPane(layout ?? classicLayout(), paneId)?.pane.sessionKey;
    if (!selectedKey || !areUiSessionKeysEquivalent(selectedKey, sessionKey)) {
      return;
    }
    const route = data();
    const inactive = layout !== undefined && layout.activePaneId !== paneId;
    if (
      !inactive &&
      areUiSessionKeysEquivalent(route?.sessionKey, sessionKey) &&
      (route?.face ?? "chat") === face
    ) {
      syncRouteBindings();
      return;
    }
    if (inactive) {
      persistLayout(setActivePane(layout, paneId));
    }
    updateRoute(sessionKey, false, face);
  };

  const handleUiCommand = (event: Event) => {
    if (!presented() || pendingCreate() || !(event instanceof CustomEvent)) {
      return;
    }
    // SAFETY: UI_COMMAND_EVENT comes from the validated Gateway adapter or typed local actions.
    const { command, sessionKey: sourceSessionKey, agentId } = event.detail as UiCommandDetail;
    if (
      command.kind !== "navigate" &&
      command.kind !== "split" &&
      command.kind !== "focus" &&
      command.kind !== "close-pane"
    ) {
      return;
    }
    const sessionKey = ownedChatPaneSessionKey(context, command.sessionKey, agentId);
    if (command.kind === "navigate") {
      event.preventDefault();
      const activePaneId = state.splitLayout?.activePaneId;
      if (activePaneId !== undefined && retainedSessions.unboundPaneIds.has(activePaneId)) {
        adoptPaneNavigation(activePaneId, sessionKey, agentId);
      }
      updateRoute(sessionKey, false, undefined, agentId);
      return;
    }
    if (command.kind === "split" && (state.narrow || nativeConversation)) {
      return;
    }
    const currentSessionKey = ownedRouteData()?.sessionKey.trim();
    const layout =
      state.splitLayout ??
      (command.kind === "split" && currentSessionKey
        ? classicLayout(currentSessionKey)
        : undefined);
    if (!layout) {
      return;
    }
    if (command.kind === "close-pane") {
      const target = panesOf(layout).find((pane) => pane.sessionKey === sessionKey);
      if (target) {
        event.preventDefault();
        closeSplitPane(layout, target.id);
      }
      return;
    }
    const next = applyUiCommandToSplitLayout(
      layout,
      { ...command, sessionKey },
      sourceSessionKey ? ownedChatPaneSessionKey(context, sourceSessionKey, agentId) : undefined,
    );
    if (next === layout) {
      return;
    }
    event.preventDefault();
    persistLayout(next);
    const activePane = next && findPane(next, next.activePaneId)?.pane;
    if (activePane) {
      updateRouteToPane(activePane);
    }
  };

  // Rendering

  const sources = [
    projectOwner(context.gateway, (gateway) => gateway.snapshot.hello, Object.is),
    projectOwner(context.placementStartup, (startup) => startup),
    projectSource(context.chatSubmissions, {
      read: (owner) => owner.creation,
      subscribe: (owner, notify) => owner.subscribeCreate(notify),
      equality: "revision",
    }),
    ...(context.nativeConversation
      ? [projectOwner(context.nativeConversation, (native) => native.presentation)]
      : []),
    projectOwner(mcpAppUnmountGate, (gate) => gate.retiring),
    projectOwner(retainedSessions, (owner) => owner),
  ];

  const resize = (change: (layout: ChatSplitLayout) => ChatSplitLayout) => {
    if (state.splitLayout) {
      state.splitLayout = change(state.splitLayout);
    }
  };

  const snapshot = computed(() => {
    for (const source of sources) {
      source.read();
    }
    const creating = pendingCreate();
    const layout = creating ? classicLayout() : routeLayout();
    // Retaining a session can drop another one, whose pane saves its draft first.
    const retained = untracked(() =>
      creating
        ? retainedSessions.retainProvisional(panesOf(layout))
        : retainedSessions.retain(panesOf(layout)),
    );
    const paneKeys = chatPagePaneOwnerKeys(context, layout, retained);
    const splitMode = !creating && state.splitLayout !== undefined && !singleBoundPane();
    const onboarding = state.mounted && host.closest(".shell--onboarding") !== null;
    const next = createChatPageSnapshot(layout, {
      retainedSessions: retained,
      unboundPaneIds: creating ? undefined : retainedSessions.unboundPaneIds,
      pane: {
        context,
        data: paneData(),
        consumedDraftData: state.consumedDraftData,
        draftFocus,
        presented: conversationPresented(),
        narrow: state.narrow,
        splitMode,
        mergedChrome: mergeChatPageChrome(state.webNavigation, onboarding),
        onboarding,
        navDrawerOpen: inputs.navDrawerOpen(),
        gatewayStatus: inputs.gatewayStatus(),
        chatMessagesBySession: messageCache,
        sessionSnapshotStore: snapshotStore,
        onFocusPane: handleFocusPane,
        onFaceChange: handlePaneFaceChange,
        onPaneSessionChange: handlePaneSessionChange,
        onSessionDeleted: retainedSessions.removeSession,
        onOpenSplitView:
          splitMode || state.narrow || nativeConversation ? undefined : openSplitView,
        onClosePane: splitMode ? handleClosePane : undefined,
        onSplitDown: splitMode ? handleSplitDown : undefined,
        onSplitRight: splitMode ? handleSplitRight : undefined,
      },
      onResizePanes: (columnId, paneIndex, ratio) =>
        resize((current) => resizePanes(current, columnId, paneIndex, ratio)),
      onResizeColumns: (columnIndex, ratio) =>
        resize((current) => resizeColumns(current, columnIndex, ratio)),
      onResizeEnd: () => persistLayout(state.splitLayout),
    });
    return untracked(() =>
      mcpAppUnmountGate.render(
        JSON.stringify([...paneKeys]),
        () => next,
        () =>
          chatPanesWithin(host).filter(
            (pane) => !paneKeys.has(pane.dataset["mcpAppOwnerKey"] ?? ""),
          ),
      ),
    );
  });

  /** A pane has the draft of the address, so the address drops it. */
  function consumeRouteDraft(route: SessionChatRouteData, activePaneId: string): void {
    const pane = retainedSessions.findPane(activePaneId, route.sessionKey);
    const draftRouteHref = routeHref;
    if (!pane) {
      return;
    }
    void Promise.resolve(pane.updateComplete).then(() => {
      if (
        !disposed &&
        conversationPresented() &&
        window.location.href === draftRouteHref &&
        paneData() === route &&
        state.consumedDraftData !== route
      ) {
        draftFocus.beforeDraftCleanup(route);
        state.consumedDraftData = route;
        updateRoute(route.sessionKey, true, route.face ?? "chat");
      }
    });
  }

  function rendered(presentationChanged: boolean, renderedSnapshot: ChatPageSnapshot): void {
    prefetch.sync();
    const isPresented = conversationPresented();
    if (wasConversationPresented && !isPresented) {
      retainedSessions.suspend();
      sessionDrop.clear();
    }
    wasConversationPresented = isPresented;
    if (!isPresented || pendingCreate()) {
      closeFocus.clear();
      viewerPresence.clear();
      return;
    }
    const layout = routeLayout();
    resumeStagedPanes(chatPanesWithin(host), layout, state.narrow);
    viewerPresence.sync(context.gateway, layout, state.narrow, unwatchedPaneIds(layout));
    closeFocus.restore(state.splitLayout, mcpAppUnmountGate.retiring);

    const route = paneData();
    const activeSessionKey = state.splitLayout
      ? (findPane(state.splitLayout, state.splitLayout.activePaneId)?.pane.sessionKey ?? null)
      : undefined;
    const draftRendered = draftFocus.rendered(route, activeSessionKey, state.consumedDraftData);
    const routeChanged = data() !== processedRouteData;
    if (route && (routeChanged || presentationChanged)) {
      processedRouteData = data();
      routeHref = window.location.href;
      if (followCanonicalLocation(route)) {
        return;
      }
      if (routeChanged || !singleBoundPane()) {
        syncRouteToActivePane();
      }
      syncRouteBindings();
      retainedSessions.settleRoute();
    }
    if (route && draftRendered && renderedSnapshot.options.pane.data === route) {
      consumeRouteDraft(route, renderedSnapshot.layout.activePaneId);
    }
    const singlePane = singleBoundPane();
    const singleColumn = state.splitLayout?.columns[0];
    if (
      singlePane &&
      singleColumn &&
      !mcpAppUnmountGate.retiring &&
      areUiSessionKeysEquivalent(singlePane.sessionKey, route?.sessionKey)
    ) {
      state.classicColumnId = singleColumn.id;
      state.classicPaneId = singlePane.id;
      persistLayout(undefined);
    }
  }

  const handleViewportChange = () => {
    if (!state.narrow && mediaQuery.matches) {
      sessionDrop.clear();
    }
    state.narrow = mediaQuery.matches;
    state.webNavigation = mobileNavMediaQuery.matches && !nativeConversation;
  };

  let lastPresented = untracked(presented);
  afterRenderEffect((onCleanup) => {
    const frame = snapshot();
    const nowPresented = presented();
    // A change of these can leave the frame as it is, while MCP apps shut down.
    const { splitLayout: _layout, narrow: _narrow } = state;
    let current = true;
    onCleanup(() => {
      current = false;
    });
    queueMicrotask(() => {
      if (current && !disposed) {
        const presentationChanged = lastPresented !== nowPresented;
        lastPresented = nowPresented;
        rendered(presentationChanged, frame);
      }
    });
  });
  afterNextRender(() => {
    state.mounted = host.isConnected;
    handleViewportChange();
  });

  const stops = [
    listen(window, UI_COMMAND_EVENT, handleUiCommand),
    listen(mediaQuery, "change", handleViewportChange),
    listen(mobileNavMediaQuery, "change", handleViewportChange),
    registerSessionSplitHost(host, sessionSplitAvailable),
  ];
  destroyRef.onDestroy(() => {
    disposed = true;
    for (const stop of stops) {
      stop();
    }
    closeFocus.clear();
    draftFocus.dispose();
    retainedSessions.disconnect();
  });

  untracked(() => {
    host.toggleAttribute("data-native-conversation", nativeConversation);
    retainedSessions.restore(state.splitLayout ? panesOf(state.splitLayout) : []);
    if (state.splitLayout && retainedSessions.unboundPaneIds.has(state.splitLayout.activePaneId)) {
      unboundRoute = paneData();
    }
    retainedSessions.connect();
    syncRouteToActivePane();
    syncRouteBindings();
    if (conversationPresented() && !pendingCreate()) {
      const layout = state.splitLayout ?? classicLayout();
      viewerPresence.sync(context.gateway, layout, state.narrow, unwatchedPaneIds(layout));
    }
  });

  return {
    snapshot,
    indicator: computed(() => (pendingCreate() ? null : sessionDrop.indicator())),
    sessionSplitAvailable,
  };
}
