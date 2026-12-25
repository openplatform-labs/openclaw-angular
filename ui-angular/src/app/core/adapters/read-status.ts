import type { PanelRefreshStatus } from "@ui/components/panel-refresh-status-state.ts";

/**
 * What the content area shows. Once data exists the phase stays "ready": a refresh, a lost
 * connection and a failed refresh are flags beside the content and never replace it.
 */
export type ReadPhase =
  /** Nothing is selected, or nothing asked for the data yet. */
  "idle" | "denied" | "disconnected" | "loading" | "failed" | "ready";

export type ReadStatus = Readonly<{
  phase: ReadPhase;
  hasLoaded: boolean;
  /** A read is running. */
  pending: boolean;
  /** A read is running behind content that stays visible. */
  refreshing: boolean;
  /** The content may be outdated: its refresh failed or the connection was lost. */
  stale: boolean;
  /** Message to show. Null while the gateway is only starting, restarting or reconnecting. */
  error: string | null;
  /** The original rejection, for pages that branch on error codes. */
  failure: unknown;
  /** The last read failed because the gateway is not ready; it is repeated automatically. */
  awaitingGateway: boolean;
  /** Offer Retry next to `error`. */
  canRetry: boolean;
}>;

export type ReadStatusInput = {
  status: PanelRefreshStatus;
  failure: unknown;
  pending: boolean;
  /** False when there is no owner to read for. */
  selected: boolean;
  denied: boolean;
  /** Null before the page is bound to a gateway. */
  connected: boolean | null;
  /** The read starts without being asked for. */
  automatic: boolean;
};

export function resolveReadStatus(input: ReadStatusInput): ReadStatus {
  const { status, pending } = input;
  const visible = input.selected && !input.denied;
  const hasLoaded = visible && status.hasLoaded;
  const error = visible ? status.error : null;
  return {
    phase: resolvePhase(input),
    hasLoaded,
    pending: visible && pending,
    refreshing: hasLoaded && pending,
    stale: hasLoaded && status.stale,
    error,
    failure: visible ? input.failure : null,
    awaitingGateway: visible && status.awaitingGateway,
    canRetry: error !== null && input.connected === true,
  };
}

function resolvePhase(input: ReadStatusInput): ReadPhase {
  const { status, pending, connected } = input;
  if (!input.selected) {
    return "idle";
  }
  if (input.denied) {
    return "denied";
  }
  if (status.hasLoaded) {
    return "ready";
  }
  if (status.error !== null) {
    return "failed";
  }
  if (pending) {
    return "loading";
  }
  if (connected === false) {
    return "disconnected";
  }
  return input.automatic || status.awaitingGateway ? "loading" : "idle";
}
