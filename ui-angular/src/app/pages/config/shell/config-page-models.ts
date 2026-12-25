import { signal } from "@angular/core";
import type { SystemInfoResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { isGatewayAccessDeniedError } from "@ui/lib/gateway-errors.ts";
import { loadModelCatalog } from "@ui/lib/model-catalog-store.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import {
  canReadSystemInfo,
  readSystemInfo,
  SYSTEM_INFO_POLL_INTERVAL_MS,
} from "@ui/lib/system-info.ts";

export type SessionObserverModels = {
  readonly pending: boolean;
  /** The last models read stay while newer ones load. */
  readonly models: readonly ModelCatalogEntry[];
  readonly error: unknown;
};

const NO_MODELS: SessionObserverModels = { pending: false, models: [], error: undefined };

/** The utility model the gateway resolved, polled, and the models that can replace it. */
export function createConfigPageModels(options: {
  invalidate: () => void;
  gateway: () => ApplicationGateway;
  active: () => boolean;
  selectedAgent: () => string | null;
}) {
  const observerModels = signal<SessionObserverModels>(NO_MODELS);
  let modelsRequest: AbortController | null = null;
  let modelsAgent: string | null = null;
  let scope: object | null = null;
  let unavailable = false;
  let systemInfo: SystemInfoResult | null = null;
  let systemInfoUnavailable = false;
  let poll: ReturnType<typeof setInterval> | undefined;

  function requestClient(): GatewayBrowserClient | null {
    const { snapshot } = options.gateway();
    return options.active() &&
      document.visibilityState !== "hidden" &&
      !systemInfoUnavailable &&
      canReadSystemInfo(snapshot)
      ? snapshot.client
      : null;
  }

  function stopPolling() {
    clearInterval(poll);
    poll = undefined;
  }

  function startPolling() {
    stopPolling();
    poll = setInterval(() => void refreshStatus(), SYSTEM_INFO_POLL_INTERVAL_MS);
  }

  const statusRequest = createPageRequest(options.invalidate, {
    task: async (client: GatewayBrowserClient, { signal: abort }) => {
      const sample = await readSystemInfo(options.gateway(), abort);
      return requestClient() === client ? sample : null;
    },
    onComplete: (sample) => {
      if (sample) {
        systemInfo = sample.value;
        startPolling();
        refreshModels(true);
      }
    },
    onError: (error) => {
      if (isGatewayAccessDeniedError(error)) {
        systemInfo = null;
        systemInfoUnavailable = true;
      }
    },
  });

  function refreshStatus(): Promise<void> {
    const client = requestClient();
    return client && !statusRequest.pending ? statusRequest.run(client) : Promise.resolve();
  }

  function cancelModels() {
    const previous = modelsRequest;
    modelsRequest = null;
    previous?.abort();
    observerModels.update(({ models }) => ({ ...NO_MODELS, models }));
  }

  function refreshModels(force = false) {
    const client = systemInfo !== null ? requestClient() : null;
    const agentId = options.selectedAgent();
    if (!client || !agentId) {
      cancelModels();
      observerModels.set(NO_MODELS);
      unavailable = !agentId;
      if (!agentId) {
        modelsAgent = null;
      }
      return;
    }
    if (modelsAgent === agentId && (modelsRequest || unavailable || !force)) {
      return;
    }
    const changed = modelsAgent !== agentId;
    modelsAgent = agentId;
    cancelModels();
    if (changed) {
      scope = {};
      unavailable = false;
    }
    const request = new AbortController();
    modelsRequest = request;
    observerModels.update((current) => ({ ...current, pending: true }));
    options.invalidate();
    const finish = (apply: () => void) => {
      if (modelsRequest === request) {
        modelsRequest = null;
        apply();
        options.invalidate();
      }
    };
    loadModelCatalog(client, { agentId, signal: request.signal }).then(
      ({ models }) =>
        finish(() => {
          const current = requestClient() === client && options.selectedAgent() === agentId;
          observerModels.update((previous) => ({
            ...NO_MODELS,
            models: current ? models : previous.models,
          }));
        }),
      (error: unknown) =>
        finish(() => {
          unavailable = isGatewayAccessDeniedError(error);
          observerModels.update(({ models }) => ({ pending: false, models, error }));
        }),
    );
  }

  return {
    models: observerModels.asReadonly(),
    /** Changes with the agent, whose models are other ones. */
    get scope() {
      return scope;
    },
    get unavailable() {
      return unavailable;
    },
    get resolvedModel() {
      return systemInfo?.defaultAgentUtilityModel;
    },
    refreshStatus,
    synchronize() {
      if (!requestClient()) {
        stopPolling();
        statusRequest.cancel();
        cancelModels();
      } else if (!systemInfo || !poll) {
        startPolling();
        void refreshStatus();
      } else {
        refreshModels();
      }
    },
    retire() {
      if (!options.active()) {
        stopPolling();
      }
      statusRequest.cancel();
      cancelModels();
      modelsAgent = null;
    },
    reset() {
      systemInfo = null;
      systemInfoUnavailable = false;
      observerModels.set(NO_MODELS);
      scope = null;
      unavailable = false;
    },
  };
}
