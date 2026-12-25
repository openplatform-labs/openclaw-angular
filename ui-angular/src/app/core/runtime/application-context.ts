import { EnvironmentInjector, inject, runInInjectionContext } from "@angular/core";
import { sessionRefFromPath } from "@ui/app-session-route-paths.ts";
import { AssistantDock } from "@ui/app/assistant-dock.ts";
import { navigateApplicationLink } from "@ui/app/bootstrap-location.ts";
import { createApplicationNavigationPreferences } from "@ui/app/bootstrap-navigation-preferences.ts";
import { createChatAttachmentHandoff } from "@ui/app/chat-attachment-handoff.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import type { MountedApplicationShell } from "@ui/app/context-types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createScopeUpgradeCapability } from "@ui/app/device-scope-upgrade.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createGuestWelcome } from "@ui/app/guest-welcome-handle.ts";
import { createNativeChatDrafts } from "@ui/app/native-bridge.ts";
import { createApplicationOverlays } from "@ui/app/overlays.ts";
import { createApplicationPlacementStartup } from "@ui/app/session-placement-startup.ts";
import { createSidebarAttentionStore } from "@ui/app/sidebar-attention-store.ts";
import { createStartupLifecycle, type StartupStep } from "@ui/app/startup-lifecycle.ts";
import { bindUpdateConfigWriteInterlock } from "@ui/app/update-config-interlock.ts";
import { bindUpdateToast } from "@ui/app/update-toast.ts";
import { openUpdateFailureTriage } from "@ui/app/update-triage.ts";
import { createWebPushCapability } from "@ui/app/web-push.ts";
import { registerUpdateToastEnglish } from "@ui/i18n/locales/en-update-toast.ts";
import type { ChannelCapability } from "@ui/lib/channels/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { openPreferredApplicationSession } from "@ui/lib/sessions/route-navigation.ts";
import { sendSessionObserverVisibility } from "@ui/pages/chat/chat-observer.ts";
import { ControlUiPluginRuntime } from "@ui/plugins/control-ui-runtime.ts";
import { registerPluginEnvironment } from "../../shared/plugin-host/components/environment";
import { startForegroundChat } from "../bootstrap/foreground-chat";
import { startLinkRouting } from "../bootstrap/link-routing";
import { createStartupLanding } from "../bootstrap/startup-landing";
import { APPLICATION_ROUTER } from "../routing/application-router";
import { APPLICATION_RUNTIME } from "./application-runtime.token";

// resolveKnownUpdateGuidance() registers these when it first reads a failed update. Views read it in
// a `computed`, where Angular forbids the signal write that announces new texts.
registerEnglishCatalog(registerUpdateToastEnglish);

type NativeCapability = "nativeConversation" | "nativeDeviceSettings" | "nativeNotifications";
type NativeCapabilities = { [Key in NativeCapability]: ApplicationContext[Key] };
type GatewayClient = NonNullable<ApplicationGatewaySnapshot["client"]>;

export type ApplicationContextOwner = ReturnType<typeof createApplicationContext>;

/**
 * The ApplicationContext of ui/src/app/bootstrap.ts: the runtime's stores plus everything that
 * needs a router. One instance serves the application. It ends with the runtime.
 */
export function createApplicationContext() {
  const runtime = inject(APPLICATION_RUNTIME);
  const router = inject(APPLICATION_ROUTER);
  const injector = inject(EnvironmentInjector);
  const { basePath, gateway, connectionBootstrap, agents, agentSelection, config } = runtime;
  const { runtimeConfig, sessions, theme } = runtime;
  const lifecycle = createStartupLifecycle();

  const chatSubmissions = createChatSubmissions();
  const scopeUpgrade = createScopeUpgradeCapability(gateway);
  const overlays = createApplicationOverlays(gateway, {
    connectionBootstrap,
    drainConfigWrites: () => runtimeConfig.waitForPendingWrites(),
    onUpdateFailure: (failure, admission) =>
      void openUpdateFailureTriage(context, failure, admission),
  });
  const sidebarAttention = createSidebarAttentionStore({
    gateway,
    config,
    agentSelection,
    agents,
    overlays,
    connectionBootstrap,
  });
  const nativeChatDrafts = createNativeChatDrafts();
  const webPush = createWebPushCapability(gateway, { connectionBootstrap });
  const placementStartup = createApplicationPlacementStartup({
    gateway,
    sessions,
    chatSubmissions,
  });
  const chatAttachmentHandoff = createChatAttachmentHandoff(gateway);
  const landing = createStartupLanding({
    runtime,
    lifecycle,
    replace: (routeId, options) => context.replace(routeId, options),
  });
  const plugins = new ControlUiPluginRuntime(() => context, landing.offerPluginPage);
  const guestWelcome = runtime.startsApplicationRouter
    ? createGuestWelcome({
        gateway,
        isHomeLanding: landing.isHomeLanding,
        openSession: (sessionKey, agentId) =>
          openPreferredApplicationSession(context, sessionKey, agentId),
      })
    : undefined;

  let channels: ChannelCapability | undefined;
  let shell: MountedApplicationShell | null = null;
  const native: NativeCapabilities = {
    nativeConversation: null,
    nativeDeviceSettings: null,
    nativeNotifications: null,
  };

  const context: ApplicationContext = {
    basePath,
    resourceBasePath: runtime.resourceBasePath,
    lifecycleAbortSignal: lifecycle.signal,
    get routeOutlet() {
      return shell?.routeOutlet;
    },
    router,
    gateway,
    connectionBootstrap,
    agents,
    get offlineSessionDefaults() {
      return runtime.readOfflineSessionDefaults();
    },
    agentIdentity: runtime.agentIdentity,
    agentSelection,
    settingsAgentSelection: runtime.settingsAgentSelection,
    acquireChannels(create) {
      lifecycle.signal.throwIfAborted();
      if (!channels) {
        // A page may be the first to ask. Its signal projections must not end with that page.
        const owner = runInInjectionContext(injector, () => create(gateway));
        channels = owner;
        lifecycle.addDisposer(() => owner.dispose());
      }
      return channels;
    },
    config,
    scopeUpgrade,
    sidebarAttention,
    runtimeConfig,
    sessions,
    placementStartup,
    plugins,
    guestWelcome,
    assistantDock: new AssistantDock(),
    overlays,
    navigation: createApplicationNavigationPreferences(theme),
    theme,
    nativeChatDrafts,
    get nativeConversation() {
      return native.nativeConversation;
    },
    get nativeDeviceSettings() {
      return native.nativeDeviceSettings;
    },
    get nativeNotifications() {
      return native.nativeNotifications;
    },
    webPush,
    chatSubmissions,
    chatAttachmentHandoff,
    navigate: (routeId, options) => {
      // open() logs the failure.
      context.navigateAndWait(routeId, options).catch(() => undefined);
    },
    navigateAndWait: (routeId, options) => {
      landing.cancelPluginPage();
      return router.open(routeId, options);
    },
    replace: (routeId, options) => {
      landing.cancelPluginPage();
      router.open(routeId, options, "replace").catch(() => undefined);
    },
    revalidate: router.revalidate,
    preload: router.preload,
  };
  registerPluginEnvironment(context, injector);

  const foregroundChat = startForegroundChat(context, {
    opensSession:
      runtime.startsApplicationRouter &&
      sessionRefFromPath(runtime.startLocation.pathname, basePath) !== null,
  });

  let observedClient: GatewayClient | null = null;
  let recoveredClient: GatewayClient | null = null;
  const stops = [
    bindUpdateConfigWriteInterlock(overlays, runtimeConfig),
    bindUpdateToast(gateway, overlays),
    gateway.subscribe((snapshot) => {
      const client = snapshot.phase === "connected" ? snapshot.client : null;
      if (client && observedClient !== client) {
        void connectionBootstrap.run(
          "session-observer",
          () => sendSessionObserverVisibility(gateway.snapshot),
          { background: Boolean(pendingReconnectReply(client)) },
        );
      }
      observedClient = client;
      if (!client) {
        recoveredClient = null;
      } else if (client.recoveryScopeReady && recoveredClient !== client) {
        recoveredClient = client;
        placementStartup.resumeRecovery();
      }
    }),
    foregroundChat.dispose,
    startLinkRouting(context, { signal: lifecycle.signal, shell: () => shell }),
  ];

  const connectNativeApp = async () => {
    const { startNativeCapabilities } = await import("@ui/app/native-startup.runtime.ts");
    await startNativeCapabilities(context, lifecycle, (capabilities) => {
      native.nativeConversation = capabilities.conversation;
      native.nativeDeviceSettings = capabilities.deviceSettings;
      native.nativeNotifications = capabilities.notifications;
      const { conversation } = capabilities;
      router.interceptWith(
        conversation && ((location) => conversation.interceptNavigation(location)),
      );
    });
  };

  let nativeStart: Promise<void> | undefined;
  const startNative = () =>
    (nativeStart ??= hasWebKitHandlers() ? connectNativeApp() : Promise.resolve());
  let started: Promise<void> | undefined;

  const dispose = () => {
    router.interceptWith(null);
    lifecycle.stop();
    for (const stop of stops) {
      stop();
    }
    scopeUpgrade.dispose();
    sidebarAttention.dispose();
    placementStartup.dispose();
    overlays.dispose();
    nativeChatDrafts.dispose();
    webPush.dispose();
    chatSubmissions.clear();
    chatAttachmentHandoff.dispose();
  };
  runtime.signal.addEventListener("abort", dispose, { once: true });

  return {
    context,
    /** The chat page reports its session here, so that its transcript loads before other reads. */
    foregroundChat,
    /** Opens a link to this application in place. False when the browser must follow it. */
    navigateAppLink: (url: URL) => navigateApplicationLink(context, url),
    /** The shell registers its element and route outlet here, and null when it is destroyed. */
    setShell(mounted: MountedApplicationShell | null): void {
      shell = mounted;
    },
    /**
     * Connects the app that embeds this page, if there is one. The gateway may connect afterwards:
     * the app then follows it from the beginning.
     */
    startNative,
    /** Every caller gets the same start. */
    start(): Promise<void> {
      const steps: StartupStep[] = [
        startNative,
        () => guestWelcome?.start(),
        landing.welcomeMember,
        () => {
          plugins.start();
          return () => plugins.dispose();
        },
        () => landing.open(context),
      ];
      return (started ??= lifecycle.run(steps));
    },
  };
}

function hasWebKitHandlers(): boolean {
  // SAFETY: WebKit adds this optional map. startNativeCapabilities checks each handler in it.
  const host = window as Window & { webkit?: { messageHandlers?: unknown } };
  return Boolean(host.webkit?.messageHandlers);
}
