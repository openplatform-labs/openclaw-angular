import { DestroyRef, inject } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { SystemAgentSetupDetectResult, SystemAgentSetupVerifyResult } from "@ui/api/types.ts";
import type { ModelSetupConnection } from "@ui/pages/model-setup/first-run-setup.ts";
import {
  captureModelSetupResult,
  type ModelSetupTaskResult,
} from "@ui/pages/model-setup/model-setup-task-result.ts";
import {
  MODEL_SETUP_DETECT_TIMEOUT_MS,
  MODEL_SETUP_VERIFY_TIMEOUT_MS,
} from "@ui/pages/model-setup/state.ts";

export type ModelSetupDetectOutcome = ModelSetupTaskResult<SystemAgentSetupDetectResult> & {
  agentId: string | null;
  hello: ModelSetupConnection["hello"];
  token: object;
};

/** Runs one request at a time: a new call aborts the one before, whose result is dropped. */
function createSetupRequest<Args, Result>(
  request: (args: Args, signal: AbortSignal) => Promise<Result | undefined>,
  onComplete?: (result: Result) => boolean | void,
) {
  let controller: AbortController | undefined;
  inject(DestroyRef).onDestroy(() => {
    const retired = controller;
    controller = undefined;
    retired?.abort();
  });
  return async (args: Args): Promise<Result | undefined> => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    const result = await request(args, current.signal);
    if (controller !== current || current.signal.aborted) {
      return undefined;
    }
    if (result !== undefined && onComplete?.(result) === false) {
      return undefined;
    }
    return result;
  };
}

/** Port of ui/src/pages/model-setup/rpc.ts. Call it in an injection context. */
export function createModelSetupDetectRequest(options: {
  getHello: () => ModelSetupConnection["hello"];
  /** What can be offered before the search on the gateway's computer is done. */
  onOptions: (
    outcome: Extract<ModelSetupDetectOutcome, { value: SystemAgentSetupDetectResult }>,
  ) => void;
  /** Returns false when the result belongs to someone else by now. */
  onComplete: (outcome: ModelSetupDetectOutcome) => boolean | void;
}) {
  return createSetupRequest<
    readonly [GatewayBrowserClient | null, string | null, object | null, boolean?],
    ModelSetupDetectOutcome
  >(async ([client, agentId, token, withOptions], signal) => {
    if (!client || !token) {
      return undefined;
    }
    const hello = options.getHello();
    const params = agentId ? { agentId } : {};
    const detection = captureModelSetupResult(client, () =>
      client.request<SystemAgentSetupDetectResult>("openclaw.setup.detect", params, {
        timeoutMs: MODEL_SETUP_DETECT_TIMEOUT_MS,
        signal,
      }),
    );
    if (withOptions) {
      void client
        .request<SystemAgentSetupDetectResult>("openclaw.setup.options", params, {
          timeoutMs: MODEL_SETUP_DETECT_TIMEOUT_MS,
          signal,
        })
        .then(
          (value) => {
            if (!signal.aborted) {
              options.onOptions({ client, value, agentId, hello, token });
            }
          },
          () => undefined,
        );
    }
    return { ...(await detection), agentId, hello, token };
  }, options.onComplete);
}

export function createModelSetupVerifyRequest() {
  return createSetupRequest<
    readonly [GatewayBrowserClient | null, string | null, "utility" | undefined],
    ModelSetupTaskResult<SystemAgentSetupVerifyResult>
  >(async ([client, agentId, modelTarget], signal) =>
    client
      ? captureModelSetupResult(client, () =>
          client.request<SystemAgentSetupVerifyResult>(
            "openclaw.setup.verify",
            { ...(agentId ? { agentId } : {}), ...(modelTarget ? { modelTarget } : {}) },
            { timeoutMs: MODEL_SETUP_VERIFY_TIMEOUT_MS, signal },
          ),
        )
      : undefined,
  );
}
