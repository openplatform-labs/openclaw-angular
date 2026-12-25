import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { observeState } from "@ui/lib/reactive/observe-state.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { computed, DestroyRef, inject } from "@angular/core";
import { injectAppLifetime, type AppLifetime } from "../../agents/state/app-lifetime";
import { createModelSearch, MODEL_SEARCH_METHOD } from "./model-search";

registerEnglishCatalog(registerSettingsEnglish);

export const MODEL_PULL_START_METHOD = "ollama.pull.start";
const MODEL_PULL_CANCEL_METHOD = "ollama.pull.cancel";
const MODEL_PULL_PROGRESS_EVENT = "plugin.ollama.pull.progress";

export const MODEL_PULL_PROVIDERS = ["llmman", "ollama"] as const;
export type ModelPullProvider = (typeof MODEL_PULL_PROVIDERS)[number];
export const modelPullCancelsServerWork = (provider: ModelPullProvider) => provider === "ollama";
export function defaultModelPullProvider(configured: readonly string[]): ModelPullProvider {
  return MODEL_PULL_PROVIDERS.find((provider) => configured.includes(provider)) ?? "llmman";
}

const MAX_NOTICES = 5;

export type ModelPullRun = {
  pullId: string;
  provider: ModelPullProvider;
  model: string;
  phase: "pulling" | "cancelling" | "succeeded" | "failed" | "cancelled" | "detached";
  status: string;
  completed?: number;
  total?: number;
  notices: readonly string[];
  message: string;
};

type ModelPullState = {
  provider: ModelPullProvider | null;
  model: string;
  run: ModelPullRun | null;
};

function byteCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function modelPullPercent(run: Pick<ModelPullRun, "completed" | "total">): number | null {
  return run.total && run.completed !== undefined
    ? Math.min(100, Math.floor((100 * run.completed) / run.total))
    : null;
}

const owners = new WeakMap<ApplicationGateway, ModelPullOperations>();

export function modelPullOperations(
  gateway: ApplicationGateway,
  appLifetime: AppLifetime,
): ModelPullOperations {
  let owner = owners.get(gateway);
  if (!owner) {
    owner = appLifetime(() => new ModelPullOperations(gateway));
    owners.set(gateway, owner);
  }
  owner.synchronize();
  return owner;
}

class ModelPullOperations {
  private readonly projection = observeState<ModelPullState>({
    provider: null,
    model: "",
    run: null,
  });
  readonly state = this.projection.state;
  readonly subscribe = this.projection.subscribe;
  private readonly pulledListeners = new Set<() => void>();

  private connectionRevision: number;

  constructor(private readonly gateway: ApplicationGateway) {
    this.connectionRevision = gateway.connectionRevision;
    gateway.subscribe(() => this.synchronize());
  }

  synchronize() {
    const revision = this.gateway.connectionRevision;
    if (revision !== this.connectionRevision) {
      this.connectionRevision = revision;
      this.state.provider = null;
      this.state.model = "";
      this.state.run = null;
    }
  }

  get running(): boolean {
    const phase = this.state.run?.phase;
    return phase === "pulling" || phase === "cancelling";
  }

  onPulled(listener: () => void): () => void {
    this.pulledListeners.add(listener);
    return () => this.pulledListeners.delete(listener);
  }

  setProvider(provider: ModelPullProvider) {
    this.state.provider = provider;
  }

  setModel(model: string) {
    this.state.model = model;
  }

  dismiss() {
    if (!this.running) {
      this.state.run = null;
    }
  }

  async start(provider: ModelPullProvider): Promise<ModelPullRun["phase"] | undefined> {
    this.synchronize();
    const client = this.gateway.snapshot.client;
    const model = this.state.model.trim();
    if (!client || !model || this.running) {
      return undefined;
    }
    const pullId = generateUUID();
    const current = () => {
      this.synchronize();
      const run = this.state.run;
      return run?.pullId === pullId ? run : undefined;
    };
    const update = (change: Partial<ModelPullRun>) => {
      const run = current();
      if (run) {
        this.state.run = { ...run, ...change };
      }
    };
    this.state.run = {
      pullId,
      provider,
      model,
      phase: "pulling",
      status: "",
      notices: [],
      message: "",
    };
    const unsubscribe = this.gateway.subscribeEvents((event) => {
      const run = current();
      if (run) {
        const progress = readProgress(event, pullId);
        if (progress) {
          update({
            ...(progress.status ? { status: progress.status } : {}),
            ...(progress.total !== undefined && progress.completed !== undefined
              ? { total: progress.total, completed: Math.min(progress.completed, progress.total) }
              : {}),
            ...(progress.notice
              ? { notices: [...run.notices, progress.notice].slice(-MAX_NOTICES) }
              : {}),
          });
        }
      }
    });
    try {
      const reply = await client.request(
        MODEL_PULL_START_METHOD,
        { pullId, provider, model },
        { timeoutMs: null },
      );
      const outcome = isRecord(reply) ? reply.outcome : undefined;
      if (outcome === "succeeded" || outcome === "cancelled" || outcome === "detached") {
        update({ phase: outcome });
      } else {
        update({
          phase: "failed",
          message:
            outcome === "failed" && isRecord(reply) && typeof reply.message === "string"
              ? reply.message
              : t("modelProviders.pull.unexpectedReply"),
        });
      }
    } catch (error) {
      update({ phase: "failed", message: formatUiError(error) });
    } finally {
      unsubscribe();
    }
    const phase = current()?.phase;
    if (phase === "succeeded") {
      for (const listener of this.pulledListeners) {
        listener();
      }
    }
    return phase;
  }

  async cancel() {
    this.synchronize();
    const client = this.gateway.snapshot.client;
    const run = this.state.run;
    if (!client || run?.phase !== "pulling") {
      return;
    }
    const { pullId } = run;
    this.state.run = { ...run, phase: "cancelling", message: "" };
    try {
      await client.request(MODEL_PULL_CANCEL_METHOD, { pullId });
    } catch (error) {
      this.synchronize();
      const current = this.state.run;
      if (current?.pullId === pullId && current.phase === "cancelling") {
        this.state.run = {
          ...current,
          phase: "pulling",
          message: t(
            modelPullCancelsServerWork(current.provider)
              ? "modelProviders.pull.cancelFailed"
              : "modelProviders.pull.stopWatchingFailed",
            { reason: formatUiError(error) },
          ),
        };
      }
    }
  }
}

function readProgress(event: GatewayEventFrame, pullId: string) {
  const payload = event.payload;
  if (
    event.event !== MODEL_PULL_PROGRESS_EVENT ||
    !isRecord(payload) ||
    payload.pullId !== pullId
  ) {
    return null;
  }
  return {
    status: typeof payload.status === "string" ? payload.status : undefined,
    notice: typeof payload.notice === "string" ? payload.notice : undefined,
    total: byteCount(payload.total),
    completed: byteCount(payload.completed),
  };
}

const PULL_RESULTS = {
  succeeded: { tone: "success", labelKey: "modelProviders.pull.succeeded" },
  failed: { tone: "danger", labelKey: "modelProviders.pull.failed" },
  cancelled: { tone: "info", labelKey: "modelProviders.pull.cancelled" },
  detached: { tone: "info", labelKey: "modelProviders.pull.detached" },
} as const;

export const modelPullProviderLabel = (provider: ModelPullProvider) =>
  t(
    provider === "llmman"
      ? "modelProviders.pull.providerLlmman"
      : "modelProviders.pull.providerOllama",
  );

function stopLabel(run: ModelPullRun): string {
  const cancels = modelPullCancelsServerWork(run.provider);
  if (run.phase === "cancelling") {
    return t(cancels ? "modelProviders.pull.cancelling" : "modelProviders.pull.stoppingWatch");
  }
  return t(cancels ? "modelProviders.pull.cancel" : "modelProviders.pull.stopWatching");
}

/** The download form of the page. A running download belongs to the app and survives the page. */
export function createModelPull(
  gateway: ApplicationGateway,
  options: { configuredProviders: () => readonly string[]; onPulled: () => void },
) {
  const owner = modelPullOperations(gateway, injectAppLifetime());
  const view = projectOwner(owner, (source) => source.state);
  const gatewayState = projectOwner(gateway, (source) => source.snapshot);
  const allowed = (method: string) =>
    canCallGatewayMethod(gatewayState.read(), method, "operator.admin");
  const search = createModelSearch(() => gateway);
  inject(DestroyRef).onDestroy(owner.onPulled(options.onPulled));

  const state = computed(
    () => {
      const { run, model, provider } = view.read();
      const running = run?.phase === "pulling" || run?.phase === "cancelling";
      const selected = provider ?? defaultModelPullProvider(options.configuredProviders());
      const result =
        run && run.phase !== "pulling" && run.phase !== "cancelling"
          ? {
              tone: PULL_RESULTS[run.phase].tone,
              text: t(PULL_RESULTS[run.phase].labelKey, {
                model: run.model,
                provider: modelPullProviderLabel(run.provider),
                reason: run.message,
              }),
            }
          : null;
      return {
        available: allowed(MODEL_PULL_START_METHOD),
        canSearch: selected === "llmman" && allowed(MODEL_SEARCH_METHOD),
        provider: selected,
        model,
        run,
        running,
        canStart: !running && Boolean(model.trim()),
        /** The dismissible outcome of the last download. */
        result,
        /** Why the last stop request failed, while the download goes on. */
        stopError: running && run ? run.message : "",
        percent: run ? modelPullPercent(run) : null,
        stopLabel: run ? stopLabel(run) : "",
      };
    },
    { equal: () => false },
  );

  return {
    state,
    search,
    setProvider: (provider: ModelPullProvider) => owner.setProvider(provider),
    setModel: (model: string) => owner.setModel(model),
    start: () => owner.start(state().provider),
    cancel: () => owner.cancel(),
    dismiss: () => owner.dismiss(),
  };
}

export type ModelPull = ReturnType<typeof createModelPull>;
