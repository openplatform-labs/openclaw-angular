import { signal } from "@angular/core";
import { gatewayCredentialScope } from "@openclaw/gateway-client/browser";
import { navigationUsesSessionRoster, routeIdFromPath } from "@ui/app-route-paths.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { resolveBootstrapModelCatalogTarget } from "@ui/app/bootstrap-location.ts";
import { createApplicationTheme } from "@ui/app/bootstrap-theme.ts";
import { createApplicationConfigCapability } from "@ui/app/config.ts";
import {
  createConnectionBootstrapCoordinator,
  pendingReconnectReply,
} from "@ui/app/connection-bootstrap.ts";
import { startGatewayPageActivation } from "@ui/app/gateway-page-activation.ts";
import { startGatewayPresenceActivity } from "@ui/app/gateway-presence-activity.ts";
import { createApplicationGateway } from "@ui/app/gateway-store.ts";
import { isMobileNavLayout, usesBrowserDrawer } from "@ui/app/mobile-nav-layout.ts";
import {
  loadGatewaySessionSelection,
  patchSettings,
  resolveGatewayCredentialsForUrlEdit,
} from "@ui/app/settings.ts";
import { createStartupLifecycle } from "@ui/app/startup-lifecycle.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { homeVisibleAtStartup } from "@ui/lib/sessions/home-session.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import { resolveUiConfiguredMainKey } from "@ui/lib/sessions/session-key.ts";
import { recoverMissingCredentials } from "../bootstrap/browser-bootstrap";
import { startBrowserSignInRecovery } from "../bootstrap/browser-sign-in";
import { applyDocumentPreferences } from "../bootstrap/document-preferences";
import { startWarmBoot } from "../bootstrap/warm-boot";
import type { ApplicationStartup } from "./application-startup.token";

export type ApplicationRuntime = ReturnType<typeof createApplicationRuntime>;

/**
 * Composition of the ui/src stores that need neither router nor shell. application-context.ts adds
 * the rest of ui/src/app/bootstrap.ts. main.ts prepares `initial` and opens `earlyGateway` before
 * this code has loaded; the store takes that connection over when it starts.
 */
export function createApplicationRuntime({ initial, earlyGateway }: ApplicationStartup) {
  const { startup, settings, basePath, resourceBasePath, documentMode, startsApplicationRouter } =
    initial;
  const connectionBootstrap = createConnectionBootstrapCoordinator();
  const gateway = createApplicationGateway(
    settings,
    startup.password ?? "",
    initial.hasPendingGateway ? "" : (startup.pendingBootstrapToken ?? ""),
    {
      earlyGateway,
      connectionBootstrap,
      persistDefaultConnectionSettings: documentMode === null,
      ownsWarmBoot: initial.ownsWarmBoot,
      resourceBasePath,
      getModelCatalogTarget: (gatewayUrl) => {
        const { hello } = gateway.snapshot;
        const { bootRecord } = initial;
        return resolveBootstrapModelCatalogTarget(
          initial.history.location(),
          basePath,
          gatewayUrl,
          {
            visible: homeVisibleAtStartup(hello, bootRecord),
            mainKey: resolveUiConfiguredMainKey({ hello, agentsList: bootRecord?.agents }),
          },
        );
      },
      ...(!initial.hasPendingGateway && startup.pendingBootstrapProfile
        ? { bootstrapProfile: startup.pendingBootstrapProfile }
        : {}),
      ...(startup.nativeClient ? { clientOptions: startup.nativeClient } : {}),
    },
  );
  const lifecycle = createStartupLifecycle();
  const documentGatewayScope = gatewayCredentialScope(
    `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}${resourceBasePath}`,
  );
  const isDocumentGateway = () =>
    gatewayCredentialScope(gateway.connection.gatewayUrl) === documentGatewayScope;
  const getAuth = () => ({
    hello: gateway.snapshot.phase === "connected" ? gateway.snapshot.hello : null,
    settings: { token: gateway.connection.token },
    password: gateway.connection.password,
  });
  const browserSignIn = startBrowserSignInRecovery(resourceBasePath, () =>
    isDocumentGateway() ? getAuth() : {},
  );
  const warmBoot = startWarmBoot(initial, gateway);
  const config = createApplicationConfigCapability({ resourceBasePath, getAuth });
  const agents = createAgentCapability(gateway);
  const stopDocumentPreferences = applyDocumentPreferences({
    gateway,
    config,
    settings,
    isDocumentGateway,
  });
  // Owns the persisted preferences too: ui/src/app/settings.ts keeps a single live owner.
  const theme = createApplicationTheme(settings, gateway);
  const agentSelection = createAgentSelectionCapability(
    gateway,
    agents,
    startsApplicationRouter
      ? {
          load: (gatewayUrl) => loadGatewaySessionSelection(gatewayUrl).selectedAgentId ?? null,
          save: (gatewayUrl, selectedAgentId) => {
            if (gateway.connection.gatewayUrl === gatewayUrl) {
              patchSettings({ selectedAgentId: selectedAgentId ?? undefined });
            }
          },
        }
      : undefined,
    {
      get settings() {
        return theme.settings;
      },
      subscribe: theme.subscribe,
      patch: patchSettings,
    },
  );
  const settingsAgentSelection = createAgentSelectionCapability(
    gateway,
    agents,
    undefined,
    undefined,
    { requireConfiguredAgent: true },
  );
  // Without a client the coordinator queues every task, session loads included.
  const stopConnectionBootstrap = gateway.subscribe(({ phase, client }) =>
    connectionBootstrap.synchronize({ client, connected: phase === "connected" }),
  );
  const startRoute = routeIdFromPath(initial.applicationLocation.pathname, basePath);
  const sessions = createSessionCapability(gateway, agentSelection, {
    connectionBootstrap,
    bootRecord: warmBoot.record,
    // The shell reports later changes. A closed drawer and some pages need no session roster.
    initialRosterVisible:
      !startsApplicationRouter ||
      (!usesBrowserDrawer(isMobileNavLayout()) && navigationUsesSessionRoster(startRoute)),
  });
  warmBoot.persist({ agents, sessions });
  const runtimeConfig = createRuntimeConfigCapability(gateway, {
    current: () => {
      const served = config.preferences;
      return isDocumentGateway() &&
        (gateway.snapshot.phase !== "connected" ||
          served?.profileId === gateway.snapshot.selfUser?.id)
        ? (served?.config ?? null)
        : null;
    },
    subscribe: config.subscribe,
    scheduleBackground: (task) => {
      const { client } = gateway.snapshot;
      return client && pendingReconnectReply(client)
        ? connectionBootstrap.run(task, task, { background: true })
        : task();
    },
  });

  const pendingGatewayConnection = signal(
    startup.pendingGatewayUrl === null
      ? null
      : {
          gatewayUrl: startup.pendingGatewayUrl,
          token: startup.pendingGatewayToken,
          bootstrapToken: startup.pendingBootstrapToken ?? "",
          bootstrapProfile: startup.pendingBootstrapProfile,
        },
  );

  let configClient: typeof gateway.snapshot.client = null;
  let firstConfigConnection = true;
  const stopConfigRefresh = gateway.subscribe(({ phase, client }) => {
    const connected = phase === "connected" ? client : null;
    if (connected && connected !== configClient) {
      void config.refresh({ ifNeeded: firstConfigConnection, signal: lifecycle.signal });
      firstConfigConnection = false;
    }
    configClient = connected;
  });
  const stopCredentialRecovery = recoverMissingCredentials({
    gateway,
    basePath,
    lifecycle,
    attempted: Boolean(
      initial.hasPendingGateway || startup.nativeClient || startup.pendingBootstrapToken,
    ),
  });

  return {
    basePath,
    resourceBasePath,
    documentMode,
    focusLocation: initial.focusLocation,
    /** Where the document was opened, base path included. */
    startLocation: initial.applicationLocation,
    /** The address, saved settings and history that the startup steps continue from. */
    startup: initial,
    /** False for approval, question and focus documents. */
    startsApplicationRouter,
    /** Aborts when the runtime is disposed. */
    signal: lifecycle.signal,
    isDocumentGateway,
    /** True until the gateway confirms or refuses the roster saved by the last visit. */
    get warmBoot() {
      return warmBoot.active;
    },
    readOfflineSessionDefaults: warmBoot.readSessionDefaults,
    /** The dialog that a signed-out proxy session asks for. */
    browserSignIn,
    /** The server's own statement that its configuration cannot be edited. */
    get readOnlyConfig() {
      return isDocumentGateway() ? config.current.readOnlyConfig : undefined;
    },
    gateway,
    connectionBootstrap,
    theme,
    preferences: theme,
    config,
    agents,
    agentIdentity: createAgentIdentityCapability(gateway, warmBoot.readAgentIdentity),
    agentSelection,
    settingsAgentSelection,
    sessions,
    runtimeConfig,
    /** A gateway named by the URL. Connect only after the user confirms it. Tracked by signals. */
    get pendingGatewayConnection() {
      return pendingGatewayConnection();
    },
    confirmPendingGatewayConnection(): void {
      const pending = pendingGatewayConnection();
      if (!pending) {
        return;
      }
      pendingGatewayConnection.set(null);
      const credentials = resolveGatewayCredentialsForUrlEdit(
        gateway.connection.gatewayUrl,
        pending.gatewayUrl,
        gateway.connection,
      );
      gateway.connect({
        gatewayUrl: pending.gatewayUrl,
        token: pending.bootstrapToken ? "" : (pending.token ?? credentials.token),
        password: credentials.password,
        bootstrapToken: pending.bootstrapToken,
        bootstrapProfile: pending.bootstrapProfile ?? undefined,
      });
    },
    cancelPendingGatewayConnection(): void {
      pendingGatewayConnection.set(null);
    },
    start(): Promise<void> {
      const { bootstrapToken, token, password } = gateway.connection;
      const waitForHello = bootstrapToken && !token && !password && isDocumentGateway();
      if (!lifecycle.signal.aborted && !waitForHello) {
        void config.refresh({ ifNeeded: true, signal: lifecycle.signal });
      }
      return lifecycle.run([
        () => {
          gateway.start();
          return () => {
            // Without credentials it belongs to nobody until the store takes it.
            if (earlyGateway && !earlyGateway.credentials && !gateway.snapshot.client) {
              earlyGateway.transport.client.stop();
            }
            gateway.stop();
          };
        },
        () => startGatewayPageActivation(gateway, document, window),
        () => startGatewayPresenceActivity(gateway, document),
      ]);
    },
    dispose(): void {
      browserSignIn.dispose();
      warmBoot.dispose();
      stopCredentialRecovery();
      stopDocumentPreferences();
      stopConfigRefresh();
      lifecycle.stop();
      stopConnectionBootstrap();
      connectionBootstrap.reset();
      runtimeConfig.dispose();
      sessions.dispose();
      settingsAgentSelection.dispose();
      agentSelection.dispose();
      agents.dispose();
      theme.dispose();
    },
  };
}
