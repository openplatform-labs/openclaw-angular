import { computed } from "@angular/core";
import { resolveControlUiAuthToken } from "@ui/app/control-ui-auth.ts";
import { availableLinkReaders } from "@ui/app/link-reader-routing.ts";
import {
  isBrowserPanelAvailable,
  isBrowserPanelSurfaceAvailable,
} from "@ui/app/panel-availability.ts";
import { normalizeChatSendShortcut } from "@ui/app/settings.ts";
import type { ShellFrame } from "./shell-frame";

/**
 * What the panels and dialogs of the shell get. A suppressed panel keeps its state but does not
 * show. While the drawer covers the page they are all inert: `view().navDrawerOpen`.
 */
export function createPanelViews(frame: ShellFrame) {
  const { view } = frame;
  /** The settings and embedded pages have no panels. */
  const suppressed = computed(() => view().settingsTakeover || view().nativeEmbed);
  const sessionKey = computed(() => (view().sessionRoute ? frame.activeSessionKey : null));

  return {
    terminal: computed(() => ({
      client: view().gatewaySnapshot.client,
      gatewayConnected: view().gatewayConnected,
      available: view().terminalAvailable,
      agentId: view().selectedAgentId,
      sessionKey: sessionKey(),
      suppressed: suppressed(),
      mobile: view().mobileNavLayout,
      themeMode: view().context.theme.resolvedMode,
      basePath: view().context.basePath,
    })),
    /** A session page has its own docks for the browser, the desktop and links. */
    docksVisible: computed(() => !view().sessionRoute),
    /** When its code fails to load, call frame.finishBrowserRestore(). */
    browser: computed(() => {
      const { context, gatewaySnapshot, gatewayConnected, selectedAgentId } = view();
      const { token, password } = context.gateway.connection;
      return {
        client: gatewayConnected ? gatewaySnapshot.client : null,
        available: isBrowserPanelSurfaceAvailable(gatewaySnapshot),
        remoteAvailable: isBrowserPanelAvailable(gatewaySnapshot),
        suppressed: suppressed(),
        agentId: selectedAgentId,
        resourceBasePath: context.resourceBasePath,
        authToken: resolveControlUiAuthToken({
          hello: gatewaySnapshot.hello,
          settings: { token },
          password,
        }),
      };
    }),
    desktop: computed(() => ({
      client: view().gatewayConnected ? view().gatewaySnapshot.client : null,
      available: view().desktopPanelAvailable,
      // The Systems page shows the desktop itself.
      suppressed: suppressed() || view().activeRoute === "systems",
      basePath: view().context.basePath,
    })),
    linkReader: computed(() => ({
      client: view().gatewaySnapshot.client,
      available: view().gatewayConnected,
      readers: availableLinkReaders(view().gatewaySnapshot),
      agentId: view().selectedAgentId,
      suppressed: suppressed(),
    })),
    assistant: computed(() => ({
      custodianAvailable: view().custodianPanelAvailable && !view().nativeEmbed,
      homeAvailable: view().homePanelAvailable && !view().nativeEmbed,
      custodianSuppressed: view().activeRoute === "custodian",
      firstUse: view().firstUse,
      pageSessionKey: frame.activeSessionKey,
      pageAgentId: view().selectedAgentId,
      pageRouteId: view().activeRoute,
      pageRouteFailed: frame.routeState.routeFailed === true,
      /** A new number asks the panel to minimize itself. */
      minimizeRequestId: frame.custodianMinimizeRequestId,
      onNavigate: frame.shellNavigation.navigate,
      getPrimaryChatPane: view().callbacks.getPrimaryChatPane,
    })),
    palette: computed(() => ({
      desktopAvailable: view().desktopPanelAvailable,
      custodianAvailable: view().custodianPanelAvailable,
    })),
    /** An embedded page has no list of shortcuts: null. */
    shortcuts: computed(() =>
      view().nativeEmbed
        ? null
        : { sendShortcut: normalizeChatSendShortcut(view().uiSettings.chatSendShortcut) },
    ),
    approvals: computed(() => {
      const { overlaySnapshot, gatewayConnected, context } = view();
      const { sessions, overlays } = context;
      return {
        queue: overlaySnapshot.approvalQueue,
        busy: overlaySnapshot.approvalBusy,
        connected: gatewayConnected,
        canGrant: overlaySnapshot.approvalCanGrant,
        errors: overlaySnapshot.approvalErrors,
        nodeNames: overlaySnapshot.approvalNodeNames,
        currentSessionKey: sessionKey() ?? undefined,
        describeSourceSession: async (key: string) =>
          (await sessions.describe({ key, includeDerivedTitles: true })).session,
        decide: (approvalId: string, decision: Parameters<typeof overlays.decideApproval>[0]) =>
          overlays.decideApproval(decision, approvalId),
      };
    }),
    devicePairing: computed(() => {
      const { overlaySnapshot, gatewayConnected, activeRoute, context } = view();
      const { overlays, runtimeConfig } = context;
      const leaveFor = (routeId: "devices" | "apps") => () => {
        overlays.closeDevicePairSetup();
        frame.shellNavigation.navigate(routeId);
      };
      return {
        open: overlaySnapshot.devicePairSetupOpen,
        disconnected: !gatewayConnected,
        sshConfig: activeRoute === "devices" ? runtimeConfig : undefined,
        lifecycle: overlaySnapshot.devicePairSetupLifecycle,
        nowMs: view().nowMs,
        pendingCount: overlaySnapshot.devicePairPendingCount,
        refresh: () => overlays.refreshDevicePairSetup(),
        setAccess: (access: Parameters<typeof overlays.setDevicePairSetupAccess>[0]) =>
          overlays.setDevicePairSetupAccess(access),
        close: () => overlays.closeDevicePairSetup(),
        manageDevices: leaveFor("devices"),
        getApps: leaveFor("apps"),
      };
    }),
  };
}
