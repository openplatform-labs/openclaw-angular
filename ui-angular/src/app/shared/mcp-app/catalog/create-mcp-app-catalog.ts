import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  type Signal,
  untracked,
} from "@angular/core";
import type {
  McpAppDiscoveredServer,
  McpAppDiscoverResult,
  McpAppExtensionTarget,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { storeSignal } from "../../../core/state/store-signal";

export type McpAppOnboarding = NonNullable<McpAppDiscoverResult["onboarding"]>[number];

export type McpAppCatalogSnapshot = {
  readonly servers: readonly McpAppDiscoveredServer[];
  readonly onboarding: readonly McpAppOnboarding[];
};

/** The apps that the gateway offers for a session. It is also a PlusMenuResourceCatalog. */
export interface McpAppCatalogStore {
  target(): McpAppExtensionTarget;
  readonly snapshot: Signal<McpAppCatalogSnapshot>;
  servers(): readonly McpAppDiscoveredServer[];
  /** The last discovery. It rejects with the error that is to be shown. */
  readonly request: Signal<{ readonly promise: Promise<void> } | undefined>;
  /** The gateway answers discoveries, and the person may start apps. */
  readonly available: Signal<boolean>;
  /** Also true for the known apps of a gateway that is reconnecting. */
  readonly visible: Signal<boolean>;
  refresh(): Promise<void>;
  /** Runs a discovery that waited for the person or for the end of a reconnect. */
  refreshDeferred(): void;
}

export type McpAppCatalogOptions = {
  readonly target: () => McpAppExtensionTarget;
  /** Creates the session of the target when it does not exist. */
  readonly prepareSession?: () => boolean;
  /** Nobody waits for the apps, so a reconnect may load what is on screen first. */
  readonly background?: () => boolean;
};

const EMPTY: McpAppCatalogSnapshot = { servers: [], onboarding: [] };

/** Catalogs of the same session on one connection share a request. */
const discoveryRequests = new WeakMap<
  GatewayBrowserClient,
  Map<string, Promise<McpAppDiscoverResult>>
>();

/**
 * Discovers the apps of a session, again for each session, connection and change of the
 * configuration. Port of ui/src/lib/mcp-app-catalog.ts. Call it in an injection context.
 */
export function createMcpAppCatalog(
  context: ApplicationContext,
  options: McpAppCatalogOptions,
): McpAppCatalogStore {
  const snapshotOf = storeSignal(context.gateway, () => context.gateway.snapshot);
  const selection = storeSignal(context.agentSelection, () => context.agentSelection.state);
  const known = signal(EMPTY);
  const request = signal<{ promise: Promise<void> } | undefined>(undefined);
  let generation = 0;
  let deferred = false;
  let preparedSessionIdentity: string | undefined;
  let targetRequest = new AbortController();
  /** The session and the connection that `known` belongs to. */
  const owner = signal<{ identity: string; client: GatewayBrowserClient | null }>({
    identity: "",
    client: null,
  });

  const target = (): McpAppExtensionTarget => {
    const value = options.target();
    return { ...value, agentId: parseAgentSessionKey(value.sessionKey)?.agentId ?? value.agentId };
  };
  const scopeKey = () => gatewayPresentationScope(context.gateway).key;

  const available = computed(() =>
    canCallGatewayMethod(snapshotOf(), "mcp.app.discover", "operator.write"),
  );
  const identity = computed(() => {
    snapshotOf();
    selection();
    const { agentId, sessionKey } = target();
    return JSON.stringify([scopeKey(), agentId, sessionKey]);
  });
  const binding = computed(
    () => {
      const { phase, hello, client } = snapshotOf();
      return [identity(), phase, hello, client, available()] as const;
    },
    { equal: (left, right) => left.every((value, index) => value === right[index]) },
  );

  async function prepare(
    destination: McpAppExtensionTarget,
    signal: AbortSignal,
    current: () => boolean,
  ): Promise<"stale" | "found" | "created"> {
    const sessionTarget = { key: destination.sessionKey, agentId: destination.agentId };
    const described = await context.sessions.describe(sessionTarget);
    if (!current()) {
      return "stale";
    }
    if (described.session) {
      return "found";
    }
    const session = await context.sessions.createResult(sessionTarget, {
      reconciliation: "background",
      signal,
    });
    if (!current()) {
      return "stale";
    }
    if (!session) {
      throw new Error(context.sessions.state.error ?? t("mcpApp.errors.sessionUnavailable"));
    }
    return "created";
  }

  async function discover(): Promise<void> {
    const { signal } = targetRequest;
    const { client, phase, hello } = context.gateway.snapshot;
    const destination = target();
    if (!client || phase !== "connected" || !available() || !destination.sessionKey) {
      return;
    }
    const requestGeneration = ++generation;
    const { connectionGeneration } = client;
    const scope = scopeKey();
    const discoveryIdentity = owner().identity;
    const pending =
      discoveryRequests.get(client) ?? new Map<string, Promise<McpAppDiscoverResult>>();
    discoveryRequests.set(client, pending);
    const requestKey = JSON.stringify([
      scope,
      connectionGeneration,
      destination.agentId,
      destination.sessionKey,
    ]);
    const current = () =>
      untracked(
        () =>
          !signal.aborted &&
          requestGeneration === generation &&
          client === context.gateway.snapshot.client &&
          client.connectionGeneration === connectionGeneration &&
          context.gateway.snapshot.phase === "connected" &&
          hello === context.gateway.snapshot.hello &&
          scope === scopeKey() &&
          JSON.stringify(destination) === JSON.stringify(target()),
      );
    try {
      if (options.prepareSession?.() && preparedSessionIdentity !== discoveryIdentity) {
        const prepared = await prepare(destination, signal, current);
        if (prepared === "stale") {
          return;
        }
        if (prepared === "created") {
          pending.delete(requestKey);
        }
        preparedSessionIdentity = discoveryIdentity;
      }
      let discovery = pending.get(requestKey);
      if (!discovery) {
        const started = client.request<McpAppDiscoverResult>("mcp.app.discover", destination);
        const release = () => {
          if (pending.get(requestKey) === started) {
            pending.delete(requestKey);
          }
        };
        void started.then(release, release);
        pending.set(requestKey, started);
        discovery = started;
      }
      const result = await discovery;
      if (current()) {
        known.set({ servers: result.servers, onboarding: result.onboarding ?? [] });
      }
    } catch (error) {
      if (current()) {
        throw error;
      }
    }
  }

  function refresh(): Promise<void> {
    deferred = false;
    const promise = untracked(discover);
    request.set({ promise });
    return promise.catch(() => undefined);
  }

  function refreshDeferred(): void {
    if (deferred) {
      void refresh();
    }
  }

  function refreshAutomatically(): void {
    const { client } = context.gateway.snapshot;
    const reply = client && options.background?.() && pendingReconnectReply(client);
    if (!reply) {
      void refresh();
      return;
    }
    deferred = true;
    const { signal } = targetRequest;
    void reply.then((resume) => {
      if (resume && !signal.aborted) {
        refreshDeferred();
      }
    });
  }

  effect(() => {
    const [next, phase, , client, canDiscover] = binding();
    untracked(() => {
      const previous = owner();
      const changed = previous.identity !== next || previous.client !== client;
      targetRequest.abort();
      targetRequest = new AbortController();
      preparedSessionIdentity = undefined;
      generation++;
      if (changed) {
        owner.set({ identity: next, client });
      }
      if (changed || (phase === "connected" && !canDiscover)) {
        known.set(EMPTY);
      }
      refreshAutomatically();
    });
  });
  const unsubscribe = context.gateway.subscribeEvents((event) => {
    if (event.event === "config.changed") {
      untracked(refreshAutomatically);
    }
  });
  inject(DestroyRef).onDestroy(() => {
    targetRequest.abort();
    unsubscribe();
  });

  const snapshot = computed(() => {
    const { identity: ownIdentity, client } = owner();
    return identity() === ownIdentity && snapshotOf().client === client ? known() : EMPTY;
  });
  return {
    target,
    snapshot,
    servers: () => snapshot().servers,
    request: request.asReadonly(),
    available,
    visible: computed(() => {
      const { servers, onboarding } = known();
      return (
        available() ||
        (snapshotOf().phase !== "connected" && servers.length + onboarding.length > 0)
      );
    }),
    refresh,
    refreshDeferred,
  };
}
