import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { isNativeMobileHost } from "@ui/app/native-web-chrome.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import type { BoardWidgetPageMenu } from "@ui/components/board/board-widget-cell-options.ts";
import { BOARD_GRID_COLUMNS } from "@ui/lib/board/grid-constants.ts";
import { isPluginPage } from "@ui/lib/board/plugin-page.ts";
import { boardProviderCacheKey, type BoardCommandEvent } from "@ui/lib/board/provider.ts";
import { updateBoardSessionView, type BoardFace } from "@ui/lib/board/settings.ts";
import type { BoardSnapshot } from "@ui/lib/board/types.ts";
import { resolveSessionKey } from "@ui/lib/sessions/navigation.ts";
import {
  buildAgentMainSessionKey,
  canonicalUiSessionKeyForPersistence,
  normalizeSessionKeyForUiComparison,
  parseAgentSessionKey,
} from "@ui/lib/sessions/session-key.ts";
import type { ChatBoardPanelSource } from "@ui/pages/chat/chat-pane-panel-source.ts";
import type { SidebarLayout } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarSlotVisible,
  openDashboardPresentation,
  sidebarDashboardPresentation,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneConversation, ResolvedBoardView } from "../../../chat/contracts";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { storeSignal } from "../../../core/state/store-signal";
import { canReadBoard, createBoardProvider } from "./board-provider";
import type { SidebarLayoutOptions } from "./panel-layout";
import type { PanelScope } from "./panel-scope";

/** The mounted board. Source: the element behind `ChatBoardPanelSource.owner.boardView`. */
export type PaneBoardView = {
  readonly isConnected: boolean;
  readonly snapshot: Pick<BoardSnapshot, "sessionKey"> | undefined;
  readonly session: Pick<PaneConversation, "sessionKey" | "agentId">;
  selectPageWidgetMenuItem(name: string, revision: number, value: string): void;
};

type Activation = {
  readonly client: PanelScope["host"]["client"];
  readonly conversation: string;
  readonly expanded: boolean;
  readonly pendingRoute: boolean;
};

/** What the board of the conversation holds, and which part of it this pane shows. */
export function createBoardView(scope: PanelScope, conversation: Signal<PaneConversation>) {
  const { context, host, inputs, gateway } = scope;
  const provider = createBoardProvider(scope, conversation);
  const themeSettings = storeSignal(context.theme, () => context.theme.settings);
  const settings = computed(
    () => {
      themeSettings();
      // Selecting a tab writes the settings without a publication of the theme.
      void host.settings;
      return context.theme.settings;
    },
    { equal: () => false },
  );
  const providerSource = () => provider.current().provider;
  const snapshot = ownerSignal(providerSource, {
    read: (source) => source.snapshot$.value,
    subscribe: (source, notify) => source.snapshot$.subscribe(notify),
  });
  const loadError = ownerSignal(providerSource, {
    read: (source) => source.loadError$.value,
    subscribe: (source, notify) => source.loadError$.subscribe(notify),
  });

  const sessionKeyOf = (key: string) => {
    const resolved = resolveSessionKey(
      key || host.sessionKey || inputs.sessionKey(),
      gateway().hello,
    );
    const normalized = normalizeSessionKeyForUiComparison(resolved);
    return normalized === "main" ? buildAgentMainSessionKey({ agentId: "main" }) : normalized;
  };

  const view = computed((): ResolvedBoardView => {
    const board = snapshot();
    // The provider keeps its identity when it has loaded, failed or lost a permission.
    loadError();
    const saved = settings().boardSessionViews?.[sessionKeyOf(board.sessionKey)]?.activeTabId;
    return {
      provider: provider.current().provider,
      snapshot: board,
      available: Boolean(inputs.boardProvider()) || canReadBoard(gateway()),
      hasBoard: board.tabs.length > 0 || board.widgets.length > 0,
      face: inputs.routeFace() ?? "chat",
      activeTabId:
        (board.tabs.some((tab) => tab.tabId === saved) ? saved : undefined) ??
        board.tabs[0]?.tabId ??
        board.widgets[0]?.tabId ??
        "",
    };
  });

  return {
    provider,
    view,
    sessionKeyOf,
    sessionKey: computed(() => sessionKeyOf(view().snapshot.sessionKey)),
    selectTab(activeTabId: string): void {
      untracked(() => {
        const sessionKey = sessionKeyOf(view().snapshot.sessionKey);
        if (sessionKey) {
          host.settings = patchSettings({
            boardSessionViews: updateBoardSessionView(
              context.theme.settings.boardSessionViews,
              sessionKey,
              { activeTabId },
            ),
          });
        }
      });
    },
  };
}

export type BoardView = ReturnType<typeof createBoardView>;

/** Shows the dashboard when the route, the gateway or the first widget of a session asks for it. */
export function createBoardPanel(
  scope: PanelScope,
  board: BoardView,
  conversation: Signal<PaneConversation>,
  layout: {
    readonly saved: Signal<SidebarLayout>;
    readonly shown: Signal<SidebarLayout>;
    commit(layout: SidebarLayout, options?: SidebarLayoutOptions): void;
    restore(layout: SidebarLayout): SidebarLayout;
  },
) {
  const { core, host, inputs, selectedRow } = scope;
  const { view, sessionKeyOf } = board;
  /** Whether each session had a board when its last snapshot arrived. */
  const presence = new Map<string, boolean | "plugin-page">();
  const boardView = signal<PaneBoardView | null>(null);
  let activation: Activation | undefined;

  const savedLayout = () =>
    loadSettings().sidebarSessionLayouts?.[
      canonicalUiSessionKeyForPersistence(host, host.sessionKey)
    ];

  const activate = (pendingRoute = false) => {
    activation = {
      client: host.client,
      conversation: boardProviderCacheKey(conversation()),
      expanded: inputs.dashboardExpanded(),
      pendingRoute,
    };
  };

  const showDashboard = (expanded: boolean) =>
    untracked(() => {
      const next = openDashboardPresentation(host.sidebarLayout, expanded ? "expanded" : "split");
      activate(inputs.routeFace() !== "dashboard" && !inputs.dashboardExpanded());
      layout.commit(next, { persist: false });
      inputs.onFaceChange()?.(inputs.paneId(), inputs.sessionKey(), "dashboard");
    });

  const available = computed(() => view().available && Boolean(board.sessionKey()));

  /** Opens the dashboard as the user left it, or as the session has it by default. */
  const openRequestedDashboard = () => {
    const saved = savedLayout();
    const row = selectedRow();
    const override = saved?.dashboardPresentationOverride;
    if (inputs.dashboardExpanded()) {
      showDashboard(true);
      return;
    }
    if (!row && (saved === undefined || override === null)) {
      return;
    }
    const presentation = override ?? row?.boardPresentation ?? "split";
    const hasDashboard = saved?.columns.some((column) =>
      column.panels.some((panel) => panel.slot === "dashboard"),
    );
    const savedPresentation =
      saved && (sidebarDashboardPresentation(saved) ?? (hasDashboard ? "split" : undefined));
    if (saved && (override === undefined || savedPresentation === presentation)) {
      activate();
      layout.commit(layout.restore(saved), { persist: false });
    } else {
      showDashboard(presentation === "expanded");
    }
  };

  const observePresence = (current: ResolvedBoardView, sessionKey: string) => {
    const previous = presence.get(sessionKey);
    const { widgets } = current.snapshot;
    const pluginPage = (previous === false || previous === "plugin-page") && isPluginPage(widgets);
    presence.set(sessionKey, pluginPage ? "plugin-page" : current.hasBoard);
    const appeared =
      previous === false
        ? current.hasBoard
        : previous === "plugin-page" && !pluginPage && widgets.length > 1;
    if (
      appeared &&
      !pluginPage &&
      core.presented() &&
      !isNativeMobileHost() &&
      current.face === "chat" &&
      !savedLayout()
    ) {
      showDashboard((selectedRow()?.boardPresentation ?? "split") === "expanded");
    }
  };

  const synchronize = () =>
    untracked(() => {
      const current = view();
      const sessionKey = board.sessionKey();
      const requested = inputs.routeFace() === "dashboard" || inputs.dashboardExpanded();
      const key = boardProviderCacheKey(conversation());
      const { client } = host;
      const pendingRoute =
        activation?.pendingRoute === true &&
        activation.conversation === key &&
        activation.client === client;
      if (activation && requested) {
        activation = { ...activation, pendingRoute: false };
      }
      if (!core.presented() || (!requested && !pendingRoute)) {
        activation = undefined;
      } else if (
        current.available &&
        sessionKey &&
        (activation?.conversation !== key ||
          activation.client !== client ||
          activation.expanded !== inputs.dashboardExpanded())
      ) {
        openRequestedDashboard();
      }
      if (sessionKey && current.provider.hasLoadedSnapshot) {
        observePresence(current, sessionKey);
      }
    });

  effect(() => {
    view();
    selectedRow();
    conversation();
    core.presented();
    inputs.dashboardExpanded();
    synchronize();
  });

  const handleCommand = (event: BoardCommandEvent) =>
    untracked(() => {
      if (!core.presented() || isNativeMobileHost()) {
        return;
      }
      const current = view();
      const sessionKey = board.sessionKey();
      if (!sessionKey || sessionKeyOf(event.sessionKey) !== sessionKey) {
        return;
      }
      const { command } = event;
      if (command.kind === "focus_tab") {
        if (current.snapshot.tabs.some((tab) => tab.tabId === command.tabId)) {
          board.selectTab(command.tabId);
          showDashboard(false);
        }
      } else if (current.activeTabId) {
        showDashboard(command.dock === "hidden");
      }
    });

  const commandSource = computed(() => board.provider.current().provider);
  effect((onCleanup) => onCleanup(commandSource().events.subscribe(handleCommand)));

  /** The only widget of the tab, when it fills the dashboard like a page of its own. */
  const pageWidget = computed(() => {
    const current = view();
    if (
      !selectedRow() ||
      !core.visuallyPresented() ||
      !current.provider.hasLoadedSnapshot ||
      !isSidebarSlotVisible(layout.shown(), "dashboard")
    ) {
      return undefined;
    }
    const widgets = current.snapshot.widgets.filter(
      (widget) => widget.tabId === current.activeTabId,
    );
    return widgets.length === 1 && widgets[0]?.sizeW === BOARD_GRID_COLUMNS
      ? widgets[0]
      : undefined;
  });

  const ownSession = (): PaneConversation => {
    const session = conversation();
    return {
      ...session,
      agentId: session.agentId ?? parseAgentSessionKey(view().snapshot.sessionKey)?.agentId,
    };
  };

  const owner: ChatBoardPanelSource["owner"] = {
    element: core.element,
    get presented() {
      return core.presented();
    },
    get visuallyPresented() {
      return core.visuallyPresented();
    },
    get connectionGeneration() {
      return core.connectionGeneration();
    },
    get paneId() {
      return inputs.paneId();
    },
    get sessionKey() {
      return inputs.sessionKey();
    },
    get onFaceChange() {
      return inputs.onFaceChange();
    },
    get boardView() {
      return boardView();
    },
    set boardView(element) {
      boardView.set(element);
    },
    selectBoardTab: board.selectTab,
  };

  return {
    available,
    synchronize,
    showDashboard,
    /** The stored layout is about to be read again, so a requested dashboard opens again too. */
    resetActivation(): void {
      activation = undefined;
    },
    captureNavigationFace(): BoardFace | undefined {
      return untracked(() => {
        if (isSidebarSlotVisible(host.sidebarLayout, "dashboard")) {
          activate(inputs.routeFace() !== "dashboard");
          return "dashboard";
        }
        return savedLayout() !== undefined ? "chat" : inputs.routeFace();
      });
    },
    source: computed((): ChatBoardPanelSource | null =>
      available() && !inputs.compact()
        ? {
            owner,
            board: view(),
            layout: layout.shown(),
            session: ownSession(),
            connectionGeneration: core.connectionGeneration(),
            pageWidgetName: pageWidget()?.name,
          }
        : null,
    ),
    pageWidgetMenu: computed((): BoardWidgetPageMenu | undefined => {
      const widget = pageWidget();
      if (!widget) {
        return undefined;
      }
      const { provider, snapshot } = view();
      const session = ownSession();
      return {
        widget,
        tabs: snapshot.tabs,
        canMutate: provider.canMutate,
        onSelect: (value) =>
          untracked(() => {
            const mounted = boardView();
            if (
              view().provider === provider &&
              pageWidget() === widget &&
              mounted?.isConnected &&
              mounted.snapshot?.sessionKey === snapshot.sessionKey &&
              mounted.session.agentId === session.agentId &&
              mounted.session.sessionKey === session.sessionKey
            ) {
              mounted.selectPageWidgetMenuItem(widget.name, widget.revision, value);
            }
          }),
      };
    }),
  };
}

export type BoardPanel = ReturnType<typeof createBoardPanel>;
