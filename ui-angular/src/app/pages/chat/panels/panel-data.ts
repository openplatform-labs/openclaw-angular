import { computed, linkedSignal, untracked, type Signal } from "@angular/core";
import { buildControlUiFocusPath } from "@openclaw/session-url-contract";
import { availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import { latestBrowserTabCards } from "@ui/lib/chat/browser-tab-preview.ts";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import type { createMobileSheetScrollFades } from "@ui/pages/chat/chat-mobile-scroll-fades.ts";
import type { ChatBoardPanelSource } from "@ui/pages/chat/chat-pane-panel-source.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarSlotVisible,
  setSidebarExpanded,
  sidebarMainPanel,
  toggleSidebarPanelExpanded,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { PanePanelsCore, PanePanelToggles } from "../../../chat/contracts";
import { storeSignal } from "../../../core/state/store-signal";
import type { BackgroundPanels } from "./background-panels";
import type { MobileHostState } from "./mobile-host";
import type { PanelLayout } from "./panel-layout";
import type { PanelRails } from "./panel-rails";
import type { PanelScope } from "./panel-scope";
import type { PanePanelData } from "./panel-views";
import type { SessionDiscussion } from "./session-discussion";

export type PanelDataSources = {
  readonly core: PanePanelsCore;
  readonly scope: PanelScope;
  readonly layout: PanelLayout;
  readonly mobile: MobileHostState;
  readonly rails: PanelRails;
  readonly background: BackgroundPanels;
  readonly discussion: SessionDiscussion;
  readonly board: Signal<ChatBoardPanelSource | null>;
  readonly pendingToggles: PanePanelToggles["pending"];
  readonly scrollFades: ReturnType<typeof createMobileSheetScrollFades>;
};

/** Source: the sidebarPanelDefinitions call of chat-pane-layout-render.ts, read on demand. */
export function createPanelData(sources: PanelDataSources): PanePanelData {
  const { core, scope, layout, rails, background, discussion, board, scrollFades } = sources;
  const { context, host, inputs, gateway } = scope;
  const { shown, saved } = layout;
  const pageOpen = computed(() => Boolean(sources.mobile.present(saved())?.destination.page));
  const themeMode = storeSignal(context.theme, () => context.theme.resolvedMode, {
    equal: Object.is,
  });
  const pluginPanels = storeSignal(context.plugins, () => context.plugins.registrations("panels"));
  const mainSlot = computed(() => sidebarMainPanel(shown())?.slot);

  const presentedAs = (
    slot: SidebarSlotId,
    mode: "visible" | "active" = "visible",
  ): PresentationBinding => {
    const presented = computed(
      () =>
        core.presented() &&
        (mode === "active" ? core.active() : core.visuallyPresented()) &&
        (slot === "conversation" || !pageOpen()) &&
        isSidebarSlotVisible(shown(), slot),
    );
    return { owner: core.element, isPresented: presented };
  };
  const presentations = {
    subagents: presentedAs("subagents"),
    processes: presentedAs("processes"),
    context: presentedAs("context"),
    detail: presentedAs("detail"),
    browser: presentedAs("browser", "active"),
    linkReader: presentedAs("link-reader"),
    desktop: presentedAs("desktop"),
    portal: presentedAs("portal"),
    workspace: presentedAs("workspace"),
    pane: { owner: core.element, isPresented: core.presented },
  } satisfies Record<string, PresentationBinding>;
  const pluginPresentations = new Map<SidebarSlotId, PresentationBinding>();

  const browserTabs = computed(() => {
    const history: { messages: readonly unknown[]; toolMessages: readonly unknown[] } =
      core.chatProps();
    const { messages, toolMessages } = history;
    return latestBrowserTabCards(messages, toolMessages);
  });
  const browserTabList = computed(() => [...browserTabs().values()]);
  const sessionBrowserTabs = computed(() => browserTabList().map((selection) => selection.tab));

  const desktopPanel = computed(() =>
    saved().columns[0]?.panels.find((panel) => panel.slot === "desktop"),
  );
  const desktopIsMain = () => {
    const panel = desktopPanel();
    return panel !== undefined && panel.id === saved().mainPanelId;
  };
  const desktopExpanded = computed(() => {
    const { expanded, expandedSide, columns } = saved();
    const panel = desktopPanel();
    return (
      expanded === true &&
      (desktopIsMain()
        ? !expandedSide
        : expandedSide === true && panel !== undefined && columns[0]?.activePanelId === panel.id)
    );
  });
  const toggleDesktopExpanded = () =>
    untracked(() => {
      const panel = desktopPanel();
      if (!panel) {
        return;
      }
      const main = desktopIsMain();
      host.updateSidebarLayout(
        main
          ? setSidebarExpanded(saved(), !desktopExpanded())
          : toggleSidebarPanelExpanded(saved(), panel.id),
        { dashboardPresentation: "personal" },
      );
      if (!main) {
        host.updateSidebarActivePanel(panel.id);
      }
    });
  const desktopAvailable = computed(() => isDesktopPanelAvailable(gateway()));

  /** What the link to a desktop window belongs to. A viewer then says more precisely what it shows. */
  const desktopFocus = computed(
    () => ({
      client: host.client,
      key: JSON.stringify([
        host.sessionKey,
        core.connectionGeneration(),
        desktopAvailable(),
        presentations.desktop.isPresented(),
        host.basePath,
      ]),
    }),
    { equal: (left, right) => left.key === right.key && left.client === right.client },
  );
  const desktopHref = linkedSignal({
    source: desktopFocus,
    computation: () =>
      untracked(() =>
        buildControlUiFocusPath({ kind: "desktop", session: host.sessionKey }, host.basePath),
      ),
  });
  const focusTargetChange = computed<PanePanelData["onDesktopFocusTargetChange"]>(() => {
    const focus = desktopFocus();
    return (target) => {
      if (untracked(desktopFocus) === focus) {
        desktopHref.set(buildControlUiFocusPath(target, host.basePath));
      }
    };
  });

  const workspace = computed((): PanePanelData["workspace"] => {
    const { sessionWorkspace } = rails.rails();
    const { onOpenDiff } = sessionWorkspace;
    return {
      ...sessionWorkspace,
      onOpenDiff:
        onOpenDiff && scope.usesMobileHost()
          ? () => {
              onOpenDiff();
              sources.mobile.navigate({ area: "panels", slot: "detail" });
            }
          : onOpenDiff,
    };
  });
  const showMessage = computed(() => {
    const open = core.openMessage();
    return open
      ? (messageId: string) => {
          const sheet = untracked(() => sources.mobile.present(saved()));
          if (sheet) {
            sheet.close();
          } else if (!untracked(() => isSidebarSlotVisible(shown(), "conversation"))) {
            rails.open("conversation");
          }
          open(messageId);
        }
      : undefined;
  });
  const attachmentSource: NonNullable<PanePanelData["workspaceAttachmentSource"]> = () => ({
    state: host,
    selectedSession: scope.selectedRow(),
    currentAgentId: resolveChatAgentId(host),
    chatProps: core.chatProps(),
    paneChatProps: core.chatProps(),
    gateway: context.gateway,
    presentation: scope.sessionPresentation(),
    workspacePresented: presentations.workspace.isPresented(),
    showMessage: showMessage(),
    sessionWorkspace: rails.rails().sessionWorkspace,
  });

  const openMobilePage = computed<PanePanelData["detail"]["onOpenMobilePage"]>(() =>
    scope.usesMobileHost()
      ? ({ key, title, render }, source) =>
          sources.mobile.navigate(
            {
              area: "panels",
              slot: "detail",
              // The viewers of this package return a PaneView where ui/src returns JSX.
              page: { key, title, view: render() },
              backTo: { area: "panels", slot: "detail" },
            },
            source,
          )
      : undefined,
  );
  const workspaceIntent = computed(() =>
    scope.usesMobileHost()
      ? () => sources.mobile.navigate({ area: "panels", slot: "workspace" })
      : undefined,
  );
  const detail: PanePanelData["detail"] = {
    host,
    get chat() {
      return core.chatProps();
    },
    get presentation() {
      return scope.sessionPresentation();
    },
    get onOpenMobilePage() {
      return openMobilePage();
    },
    get onWorkspaceIntent() {
      return workspaceIntent();
    },
  };

  return {
    state: host,
    detail,
    onScrollPortRef: scrollFades.register,
    get paneId() {
      return inputs.paneId();
    },
    get panePresentationId() {
      return inputs.presentationId();
    },
    get presentation() {
      return scope.sessionPresentation();
    },
    get subagentsInputRegion() {
      return inputs.inputRegion();
    },
    get themeMode() {
      return themeMode();
    },
    get agentId() {
      return resolveChatAgentId(host);
    },
    panePresentation: presentations.pane,
    subagentsPresented: presentations.subagents,
    processesPresented: presentations.processes,
    contextPresented: presentations.context,
    detailPresented: presentations.detail,
    browserPresented: presentations.browser,
    linkReaderPresented: presentations.linkReader,
    desktopPresented: presentations.desktop,
    portalPresented: presentations.portal,
    workspacePresented: presentations.workspace,
    isPluginPanelPresented(slot) {
      let presentation = pluginPresentations.get(slot);
      if (!presentation) {
        presentation = untracked(() => presentedAs(slot, "active"));
        pluginPresentations.set(slot, presentation);
      }
      return presentation;
    },

    get subagentsAvailable() {
      return !scope.catalog();
    },
    get subagentsShowRequest() {
      return background.subagentsRequest();
    },
    get processesShowRequest() {
      return background.processesRequest();
    },
    onBackToProcessDetails: background.returnToDetails,
    onSubagentSessionSelect: (sessionKey, options) =>
      untracked(() => inputs.onPaneSessionChange()?.(inputs.paneId(), sessionKey, options)),
    get contextDetails() {
      return scope.catalog() || inputs.compact() ? undefined : core.details();
    },

    get browserTabsInHeader() {
      return mainSlot() !== "browser";
    },
    get browserRefreshOnPresentation() {
      return !sources.pendingToggles().has("browser");
    },
    get preferredBrowserTab() {
      return browserTabList().at(-1);
    },
    get sessionBrowserTabs() {
      return sessionBrowserTabs();
    },
    get linkReaders() {
      return availableLinkReaders(gateway());
    },
    get linkReaderTabsInHeader() {
      return mainSlot() !== "link-reader";
    },
    onCloseLinkReader: () => rails.close("link-reader"),
    get terminalTabsInHeader() {
      return mainSlot() !== "terminal";
    },
    onCloseTerminal: () => rails.close("terminal"),

    get desktopAvailable() {
      return desktopAvailable();
    },
    get desktopExpanded() {
      return desktopExpanded();
    },
    onToggleDesktopExpanded: toggleDesktopExpanded,
    get desktopRefreshOnPresentation() {
      return !sources.pendingToggles().has("desktop");
    },
    get desktopSource() {
      const chosen = shown()
        .columns.flatMap((column) => column.panels)
        .find((panel) => panel.slot === "desktop")?.environmentId;
      return chosen ?? core.desktopTarget();
    },
    desktopRuntimeConfig: context.runtimeConfig,
    get desktopFocusHref() {
      return desktopHref();
    },
    get onDesktopFocusTargetChange() {
      return focusTargetChange();
    },

    get dashboard() {
      return board();
    },
    get workspace() {
      return workspace();
    },
    workspaceAttachmentSource: attachmentSource,
    get workspaceState() {
      return rails.workspace();
    },
    get detailContent() {
      return host.sidebarContent ?? rails.sessionDiff();
    },
    get detailPresentation() {
      return host.sidebarContent ? presentations.pane : true;
    },

    get discussion() {
      return discussion.source();
    },
    get discussionAvailable() {
      return discussion.available();
    },
    get discussionOpenUrl() {
      return discussion.source()?.openUrl ?? null;
    },
    get discussionSourceGeneration() {
      return core.connectionGeneration();
    },
    get pluginPanels() {
      return pluginPanels();
    },
  };
}
