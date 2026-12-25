import type { ShellView } from "@ui/app/app-shell-view-state.ts";
import { isGatewayConnectionAttemptPending, type GatewayStatus } from "@ui/lib/gateway-status.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

export type FirstConnectionState =
  | Exclude<GatewayStatus, "suspending" | "suspended" | "reload-required">
  | "pausing"
  | "paused"
  | "reload";

export type FirstConnectionView = {
  readonly state: FirstConnectionState;
  /** Something goes on without the person. */
  readonly busy: boolean;
  /** Offer `retry`. */
  readonly canRetry: boolean;
  readonly title: string;
  readonly description: string;
};

type ConnectionInputs = Pick<
  ShellView,
  "initialGatewayConnection" | "connectionStatus" | "gatewaySnapshot"
>;

/** What takes the place of the page until the gateway answers for the first time. */
export function readFirstConnection(view: ConnectionInputs): FirstConnectionView | null {
  if (!view.initialGatewayConnection) {
    return null;
  }
  const kind = view.connectionStatus ?? "connecting";
  const retryPending = isGatewayConnectionAttemptPending(view.gatewaySnapshot);
  const state = firstConnectionState(kind, retryPending, view.gatewaySnapshot);
  return {
    state,
    busy: state !== "offline" && state !== "paused" && state !== "reload",
    canRetry: state === "offline" && !retryPending,
    title: t(`connection.workspace.${state}.title`),
    description: t(`connection.workspace.${state}.description`),
  };
}

function firstConnectionState(
  kind: GatewayStatus,
  retryPending: boolean,
  { offlineStable, reconnectAt }: ConnectionInputs["gatewaySnapshot"],
): FirstConnectionState {
  switch (kind) {
    case "connecting":
      return offlineStable ? "reconnecting" : "connecting";
    case "offline":
      if (reconnectAt !== undefined) {
        return "reconnecting";
      }
      return retryPending ? "connecting" : "offline";
    case "suspending":
      return "pausing";
    case "suspended":
      return "paused";
    case "reload-required":
      return "reload";
    default:
      return kind;
  }
}

export function gatewayStatusLabel(kind: GatewayStatus | "connected", queuedCount = 0): string {
  const status = kind === "connected" ? t("nav.gateway.connected") : t(`connection.${kind}`);
  return queuedCount
    ? `${status} · ${t("connection.queued", { count: String(queuedCount) })}`
    : status;
}

/** For a polite live region, which is empty while there is nothing to say. */
export function connectionAnnouncement(
  view: Pick<
    ShellView,
    "floatingUpdateCard" | "shellConnectionStatus" | "gatewayStatus" | "gatewayConnected"
  >,
): string {
  if (view.floatingUpdateCard.refreshRequired) {
    return "";
  }
  if (view.shellConnectionStatus) {
    return gatewayStatusLabel(view.shellConnectionStatus, view.gatewayStatus.queuedCount);
  }
  return view.gatewayConnected ? t("nav.gateway.connected") : "";
}
