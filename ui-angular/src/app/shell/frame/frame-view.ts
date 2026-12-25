import { computed, linkedSignal } from "@angular/core";
import { beginNativeWindowDragFromTitlebar } from "@ui/app/native-window-drag.ts";
import { isNativeMacWebChromeHost } from "@ui/app/native-web-chrome.ts";
import { patchSettings } from "@ui/app/settings.ts";
import {
  anchorFromNavigationEvent,
  shouldHandleNavigationClick,
} from "@ui/lib/navigation-click.ts";
import { resolveUiSelectedSessionAgentId } from "@ui/lib/sessions/session-key.ts";
import { selectFloatingNotices } from "../outlet/floating-notices";
import { connectionAnnouncement, readFirstConnection } from "./connection-view";
import type { ShellFrame } from "./shell-frame";

/** The decisions that ui/src takes in the markup of the shell, for the component to draw. */
export function createFrameView(frame: ShellFrame) {
  const { view } = frame;
  const documentHas = (name: string) => document.documentElement.classList.contains(name);

  /** A page that brings no sidebar hides it. When the next page has one, it does not slide in. */
  const shownAtOnce = linkedSignal<
    { hidden: boolean; collapsed: boolean },
    { hidden: boolean; collapsed: boolean; instant: boolean }
  >({
    source: () => ({ hidden: view().navPageHidden, collapsed: view().navCollapsed }),
    computation: ({ hidden, collapsed }, previous) => ({
      hidden,
      collapsed,
      instant:
        (previous?.value.hidden === true && !hidden) ||
        (previous?.value.collapsed === collapsed && previous.value.instant),
    }),
    equal: (left, right) =>
      left.hidden === right.hidden &&
      left.collapsed === right.collapsed &&
      left.instant === right.instant,
  });

  const drawerCoversPage = computed(() => view().mobileNavLayout && view().navDrawerOpen);

  return {
    /** Nothing to draw yet: neither a page nor the state of the first connection. */
    starting: computed(() => !view().routeReady && !view().initialGatewayConnection),

    /**
     * The state classes of the element with class `shell`, which ui/src/styles and the preview of
     * a drag refer to. `shell--nav-resizing` comes from createSidebarResize().
     */
    shellClasses: computed(() => ({
      "shell--navigation-rail": view().railAvailable,
      "shell--chat": view().chatLikeRoute,
      "shell--session": view().sessionRoute,
      "shell--nav-collapsed": view().navCollapsed,
      "shell--nav-page-hidden": view().navPageHidden,
      "shell--nav-page-shown": shownAtOnce().instant,
      "shell--mobile-nav": view().mobileNavLayout,
      "shell--merged-chat-chrome": view().mergedChatChrome,
      "shell--floating-header": view().floatingHeader,
      "shell--nav-drawer-open": view().navDrawerOpen,
      "shell--onboarding": view().onboarding,
      "shell--embed": view().nativeEmbed,
      "shell--embed-settings": view().embedSettings,
      "shell--settings": view().settingsTakeover,
      "shell--home-control":
        view().collapsedControls && view().homePanelAvailable && !view().railAvailable,
      "shell--floating-attention": selectFloatingNotices(view().floatingUpdateCard).attention,
    })),
    shellStyle: computed(() => ({
      "--shell-nav-expanded-width": `${view().expandedNavWidth}px`,
      "--shell-nav-rail-width": `${view().railWidth}px`,
    })),
    /** The state classes of `<main id="control-ui-main" class="content" tabindex="-1">`. */
    contentClasses: computed(() => ({
      "content--chat": view().chatLikeRoute,
      "content--workbench": view().workbenchRoute,
      "content--new-session": view().activeRoute === "new-session",
      "content--connecting": view().initialGatewayConnection,
      "content--systems": view().activeRoute === "systems",
      "content--custodian": view().activeRoute === "custodian",
      "content--workboard": view().workboardLayout,
      "content--refresh-notice": view().floatingUpdateCard.refreshRequired,
    })),

    /** Make everything outside the drawer inert, except the panels, which are inert with it. */
    drawerCoversPage,
    /** On a narrow window the navigation is a dialog: role, aria-modal and tabindex -1. */
    navigation: computed(() => ({
      dialog: view().mobileNavLayout,
      modal: drawerCoversPage(),
      hidden: view().navigationSurfaceHidden,
    })),
    sidebarVisible: computed(
      () => view().railAvailable || (view().workspaceChromeVisible && !view().settingsTakeover),
    ),
    /** The gateway status at the end of the navigation, also while the sidebar loads. */
    footerStatus: computed(() =>
      view().chromeGatewayStatus.kind && (view().shellConnectionStatus || view().connectionRecovery)
        ? view().chromeGatewayStatus
        : null,
    ),
    macosTitlebar: computed(() =>
      view().nativeWebChrome && !view().onboarding
        ? {
            historyOnly: view().settingsTakeover,
            macNavigation: isNativeMacWebChromeHost() && !view().mobileNavLayout,
            navigationExpanded: !view().navCollapsed,
            canGoBack: frame.nativeHistoryState().canGoBack,
            canGoForward: frame.nativeHistoryState().canGoForward,
          }
        : null,
    ),
    headerNewSessionVisible: computed(
      () =>
        view().mobileNavLayout &&
        !view().mergedChatChrome &&
        view().activeRoute !== "new-session" &&
        (view().floatingHeader || (!view().settingsTakeover && !view().navDrawerOpen)) &&
        !view().onboarding &&
        !view().nativeWebChrome &&
        !documentHas("openclaw-native-nav"),
    ),
    /** The controls next to a collapsed navigation. Null while it is open. */
    collapsedControls: computed(() => {
      const { collapsedControls, nativeWebChrome, railAvailable, homePanelAvailable, config } =
        view();
      if (!collapsedControls) {
        return null;
      }
      const macosApp = !nativeWebChrome && documentHas("openclaw-native-macos");
      return {
        expand: nativeWebChrome || macosApp,
        environmentInitial: config.environment
          ? config.assistantIdentity.name.charAt(0)
          : undefined,
        newSession: !railAvailable,
        search: !railAvailable || macosApp,
        home: homePanelAvailable && !railAvailable,
      };
    }),
    floatingNotices: computed(() => selectFloatingNotices(view().floatingUpdateCard)),
    firstConnection: computed(() => readFirstConnection(view())),
    connectionAnnouncement: computed(() => connectionAnnouncement(view())),
    /** For plugins that replace the whole workspace. */
    pluginWorkspace: computed(() => {
      const { context, gatewaySnapshot, activeRoute } = view();
      const sessionKey = frame.activeSessionKey;
      return {
        sessionKey,
        agentId: resolveUiSelectedSessionAgentId(
          {
            assistantAgentId:
              context.agentSelection.state.selectedId ?? gatewaySnapshot.assistantAgentId,
            agentsList: context.agents.state.agentsList,
            hello: gatewaySnapshot.hello,
          },
          sessionKey,
        ),
        routeId: activeRoute,
      };
    }),

    /** The configuration is read-only. A dismissed notice returns when its text changes. */
    dismissReadOnlyNotice(): void {
      const { readOnlyConfigNotice, context } = view();
      if (readOnlyConfigNotice) {
        patchSettings({
          gatewayUrl: context.gateway.connection.gatewayUrl,
          dismissedReadOnlyConfigNotice: JSON.stringify(readOnlyConfigNotice),
        });
      }
    },

    /** For clicks anywhere in the shell: links with data-app-route stay in the application. */
    openAppLink(event: MouseEvent): void {
      if (!shouldHandleNavigationClick(event)) {
        return;
      }
      const anchor = anchorFromNavigationEvent(event);
      if (
        anchor?.hasAttribute("data-app-route") &&
        !anchor.target &&
        !anchor.hasAttribute("download") &&
        frame.runtime.navigateAppLink(new URL(anchor.href))
      ) {
        event.preventDefault();
      }
    },
    /** For mousedown in the shell: moves the window of the macOS application. */
    dragWindow: beginNativeWindowDragFromTitlebar,
  };
}
