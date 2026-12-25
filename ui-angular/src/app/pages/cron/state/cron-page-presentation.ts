import { computed, signal } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import { tryResolveCronJobEffectiveAgentId } from "@openclaw-src/cron/agent-id.ts";
import type { AgentsListResult } from "@ui/api/types.ts";
import { isCronMutationBlocked, loadCronStatus, startCronEdit } from "@ui/lib/cron/index.ts";
import type { CronFormState, CronState } from "@ui/lib/cron/types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayAvailable } from "@ui/lib/gateway-availability.ts";
import type { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import {
  loadModelCatalog,
  modelCatalogUnavailableError,
  readAgentModelCatalog,
  subscribeModelCatalogCache,
} from "@ui/lib/model-catalog-store.ts";
import type { CronContext } from "./cron-context";

type CronPresentationDeps = {
  currentState: () => CronState;
  /** Tracked read of the same state. */
  readState: () => CronState;
  connection: ReturnType<typeof createGatewayConnectionLifecycle>;
  context: () => CronContext;
  active: () => boolean;
  readingJob: () => boolean;
  modelAgentId: (state: CronState) => string | undefined;
  publish: (state: CronState) => void;
};

/** What a user action was based on. Outcomes for a replaced view are dropped. */
export type CronActionScope = { readonly state: CronState; readonly epoch: number };

export type CronModelRead = {
  readonly phase: "idle" | "loading" | "ready" | "failed";
  readonly error: string | null;
};

type ModelRequest = { state: CronState; agentId: string };
type ModelReceipt = ModelRequest & { phase: "loading" | "ready" | "failed"; failure?: unknown };

export function resolveCronModelAgentId(
  form: CronFormState,
  config: Record<string, unknown> | null,
  roster: AgentsListResult | null | undefined,
): string | undefined {
  const defaults = asNullableRecord(asNullableRecord(config?.["agents"])?.["defaults"]);
  const configuredOwner = normalizeOptionalString(
    asNullableRecord(defaults?.["systemAgent"])?.["agentId"],
  );
  const rosterOwner =
    roster &&
    (roster.selectionRequired === false ||
      (roster.selectionRequired === undefined && roster.agents.length === 1))
      ? roster.defaultId
      : undefined;
  return tryResolveCronJobEffectiveAgentId(
    { agentId: form.clearAgent ? undefined : form.agentId, sessionKey: form.sessionKey },
    configuredOwner ?? rosterOwner,
  );
}

export function createCronPresentation(deps: CronPresentationDeps) {
  const receipt = signal<ModelReceipt | null>(null);
  let request: ModelRequest | null = null;
  let stopModelCatalog: (() => void) | undefined;
  let lifetime = Promise.withResolvers<void>();

  const modelRead = computed<CronModelRead>(() => {
    const current = receipt();
    return {
      phase: current?.phase ?? "idle",
      error: current?.phase === "failed" ? formatUiError(current.failure) : null,
    };
  });
  const modelCatalog = computed(() => {
    const state = deps.readState();
    const agentId = deps.modelAgentId(state);
    const current = receipt();
    return current && current.state === state && current.agentId === agentId
      ? readAgentModelCatalog(state.client, agentId)
      : undefined;
  });

  const capture = (): CronActionScope => ({
    state: deps.currentState(),
    epoch: deps.connection.epoch,
  });
  const isCurrent = (scope: CronActionScope) =>
    scope.state === deps.currentState() && scope.epoch === deps.connection.epoch;

  async function runTask<T>(task: (cronState: CronState) => Promise<T>): Promise<T> {
    const cronState = deps.currentState();
    try {
      const result = task(cronState);
      deps.publish(cronState);
      return await result;
    } finally {
      deps.publish(cronState);
    }
  }

  function retire(): void {
    lifetime.resolve();
    lifetime = Promise.withResolvers<void>();
  }

  function reportError(scope: CronActionScope, error: unknown): void {
    if (isCurrent(scope)) {
      scope.state.cronError = formatUiError(error);
      deps.publish(scope.state);
    }
  }

  function ensureModels(state: CronState, forceRefresh: boolean): void {
    const agentId = deps.modelAgentId(state);
    if (!agentId) {
      if (request) {
        resetModels();
      }
    } else if (forceRefresh || request?.state !== state || request.agentId !== agentId) {
      void loadModels(state, agentId);
    }
  }

  async function loadModels(cronState: CronState, agentId: string): Promise<void> {
    const client = cronState.client;
    if (request?.agentId !== agentId) {
      request = null;
      receipt.set(null);
      deps.publish(cronState);
    }
    if (!client || !isGatewayAvailable(deps.context().gateway.snapshot)) {
      return;
    }
    const connectionScope = deps.connection.capture();
    if (!connectionScope) {
      return;
    }
    stopModelCatalog ??= subscribeModelCatalogCache(
      client,
      (update) => {
        if (deps.active() && deps.currentState().client === client) {
          if (update.type === "invalidated") {
            ensureModels(deps.currentState(), true);
          } else {
            deps.publish(deps.currentState());
          }
        }
      },
      () => ({ agentId: deps.modelAgentId(deps.currentState()) }),
    );
    const started: ModelRequest = { state: cronState, agentId };
    request = started;
    receipt.set({ ...started, phase: "loading" });
    const settle = (outcome: Pick<ModelReceipt, "phase" | "failure">) => {
      if (request !== started) {
        return;
      }
      // A failure that belongs to a retired connection or agent is not this editor's error.
      const current =
        deps.active() &&
        deps.currentState() === cronState &&
        deps.connection.isCurrent(connectionScope) &&
        deps.modelAgentId(cronState) === agentId;
      receipt.set({ ...started, ...(current ? outcome : { phase: "ready" }) });
    };
    try {
      const unavailable = modelCatalogUnavailableError(await loadModelCatalog(client, { agentId }));
      settle(
        unavailable ? { phase: "failed", failure: new Error(unavailable) } : { phase: "ready" },
      );
    } catch (failure) {
      settle({ phase: "failed", failure });
    }
  }

  function resetModels(): void {
    stopModelCatalog?.();
    stopModelCatalog = undefined;
    receipt.set(null);
    request = null;
  }

  return {
    capture,
    isCurrent,
    retire,
    dispose(): void {
      lifetime.resolve();
      stopModelCatalog?.();
      stopModelCatalog = undefined;
      request = null;
    },
    modelCatalog,
    modelRead,
    ensureModels,
    resetModels,
    runTask,
    refreshStatus(options: { coalesce?: boolean }) {
      return runTask((current) =>
        loadCronStatus(current, {
          ...options,
          onDefinitionChanged(job) {
            if (
              (deps.readingJob() ||
                job.pendingOwnerProfileId ||
                current.cronEditingJob?.pendingOwnerProfileId) &&
              !current.cronFormEdited &&
              !isCronMutationBlocked(current, job.id)
            ) {
              startCronEdit(current, job);
            }
          },
        }),
      );
    },
    /** Reports a failure, but stops waiting once the page has moved on. */
    async mutate(scope: CronActionScope, pending: Promise<unknown>): Promise<void> {
      try {
        await Promise.race([pending, lifetime.promise]);
      } catch (error) {
        reportError(scope, error);
      }
    },
    reportError,
  };
}
