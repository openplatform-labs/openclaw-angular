import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ConfigSnapshot, ToolsEffectiveResult } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { buildToolsEffectiveRequestKey } from "@ui/lib/agents/tools-effective.ts";
import { currentDisplayRuntimeConfig } from "@ui/lib/config/config-state-model.ts";
import { canCallGatewayMethod, canPresentGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { asNullableRecord as asRecord } from "@openclaw/normalization-core/record-coerce";
import type { ComposerCapabilityState } from "./capability-state-types";

type ReadKey = { key: string; settledRuns: number };

export type EffectiveToolsView = {
  /** The Gateway offers the preview and this user may read it. */
  available: boolean;
  result: ToolsEffectiveResult | null;
  loading: boolean;
  failed: boolean;
};

function activeConfigFingerprint(
  snapshot: ConfigSnapshot | null,
  bootstrap: Record<string, unknown> | null,
): string {
  const revision =
    snapshot?.appliedConfigHash ?? snapshot?.configRevisionHash ?? snapshot?.hash ?? null;
  return (
    revision ||
    JSON.stringify(asRecord(asRecord(snapshot?.runtimeConfig ?? bootstrap)?.mcp)?.servers ?? null)
  );
}

/**
 * Reads `tools.effective` for one pane. A result belongs to a connection, session, agent, model
 * and applied config, and is read again after a run, which can discover more tools.
 */
export class EffectiveToolsReader {
  #tools: (ReadKey & { result: ToolsEffectiveResult }) | null = null;
  #failedKey: string | null = null;
  #request: ReadKey | null = null;
  #settledRuns = 0;
  #client: GatewayBrowserClient | null = null;
  #connectionEpoch: number | undefined;
  readonly #publish: () => void;

  constructor(publish: () => void) {
    this.#publish = publish;
  }

  connect(client: GatewayBrowserClient | null, connectionEpoch: number): void {
    this.#client = client;
    this.#connectionEpoch = connectionEpoch;
    this.retire();
  }

  runSettled(): void {
    this.#settledRuns += 1;
  }

  retire(): void {
    this.#tools = null;
    this.#failedKey = null;
    this.#request = null;
  }

  view(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    agentId: string,
  ): EffectiveToolsView {
    if (!canPresentGatewayMethod(context.gateway.snapshot, "tools.effective", "operator.read")) {
      this.retire();
      return { available: false, result: null, loading: false, failed: false };
    }
    const key = this.#key(context, state, agentId);
    return {
      available: true,
      result: this.#tools?.key === key ? this.#tools.result : null,
      loading: this.#request?.key === key,
      failed: this.#failedKey === key,
    };
  }

  load(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    agentId: string,
    refresh = false,
  ): void {
    const permitted = () =>
      canCallGatewayMethod(context.gateway.snapshot, "tools.effective", "operator.read");
    if (!permitted()) {
      this.retire();
      return;
    }
    const { client, sessionKey, connectionEpoch } = state;
    const key = this.#key(context, state, agentId);
    const settledRuns = this.#settledRuns;
    const matches = (entry: ReadKey | null) =>
      entry?.key === key && entry.settledRuns === settledRuns;
    if (
      !state.connected ||
      !client ||
      !agentId.trim() ||
      !sessionKey.trim() ||
      matches(this.#request) ||
      (!refresh && (matches(this.#tools) || this.#failedKey === key))
    ) {
      return;
    }
    const request = { key, settledRuns };
    this.#request = request;
    const isCurrent = () =>
      this.#request === request &&
      this.#client === client &&
      state.client === client &&
      state.connected &&
      permitted() &&
      this.#connectionEpoch === connectionEpoch &&
      state.connectionEpoch === connectionEpoch &&
      state.sessionKey === sessionKey &&
      this.#key(context, state, agentId) === key;
    this.#failedKey = null;
    this.#publish();
    void client
      .request<ToolsEffectiveResult>("tools.effective", {
        agentId: agentId.trim(),
        sessionKey: sessionKey.trim(),
      })
      .then(
        (result) => {
          if (isCurrent()) {
            this.#tools = { key, settledRuns, result };
          }
        },
        () => {
          if (isCurrent()) {
            this.#failedKey = key;
          }
        },
      )
      .finally(() => {
        if (this.#request === request) {
          this.#request = null;
          if (this.#client === client && this.#connectionEpoch === connectionEpoch) {
            this.#publish();
          }
        }
      });
  }

  #key(context: ApplicationContext, state: ComposerCapabilityState, agentId: string): string {
    const requestKey = buildToolsEffectiveRequestKey(
      {
        chatModelCatalog: state.chatModelCatalog,
        sessions: context.sessions,
        sessionsResult: state.sessionsResult,
      },
      { agentId, sessionKey: state.sessionKey },
    );
    const config = activeConfigFingerprint(
      context.runtimeConfig.state.configSnapshot ?? null,
      currentDisplayRuntimeConfig(context.runtimeConfig.state),
    );
    return `${requestKey}\0config=${config}`;
  }
}
