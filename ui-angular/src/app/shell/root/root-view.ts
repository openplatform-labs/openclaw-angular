import type { ControlUiFocusTarget } from "@openclaw/session-url-contract";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  hasOperatorApprovalsAccess,
  hasOperatorPairingAccess,
  hasOperatorSelfReadAccess,
} from "@ui/app/operator-access.ts";
import type { ApplicationRuntime } from "../../core/runtime/application-runtime";

type FocusTarget<Kind extends ControlUiFocusTarget["kind"]> = Extract<
  ControlUiFocusTarget,
  { kind: Kind }
>;

/** What fills the window. The gateway confirmation and the other hosts lie on top of it. */
export type ShellRootView =
  /** A focus address this version does not know. */
  | { readonly kind: "focus-unsupported" }
  | { readonly kind: "focus-browser"; readonly target: FocusTarget<"browser"> }
  | { readonly kind: "focus-terminal"; readonly target: FocusTarget<"terminal"> }
  | { readonly kind: "focus-desktop"; readonly target: FocusTarget<"desktop"> }
  | { readonly kind: "focus-dashboard"; readonly target: FocusTarget<"dashboard"> }
  | { readonly kind: "login" }
  /** Nothing: the approval waits until the person decided about the gateway of its link. */
  | { readonly kind: "approval-blocked" }
  | { readonly kind: "approval"; readonly approvalId: string }
  | { readonly kind: "question"; readonly questionId: string }
  /** Connected, but the account may see nothing. The page of the connection stays reachable. */
  | { readonly kind: "no-access" }
  | { readonly kind: "shell" };

export type ShellRootInputs = {
  readonly focusLocation: ApplicationRuntime["focusLocation"];
  readonly documentMode: ApplicationRuntime["documentMode"];
  readonly snapshot: ApplicationGatewaySnapshot;
  /** /connection is open or opening. */
  readonly connectionRoute: boolean;
  readonly hasStoredDeviceToken: boolean;
  /** The application did not finish its start. */
  readonly startupPending: boolean;
  /** The start showed the roster of the last visit, which belongs to another connection now. */
  readonly rosterRetired: boolean;
  /** The person asked for this connection on the login page, which stays until it stands. */
  readonly loginPinned: boolean;
  readonly remoteIngress: boolean;
  readonly gatewayToConfirm: boolean;
};

export function selectShellRootView(inputs: ShellRootInputs): ShellRootView {
  const { focusLocation, documentMode } = inputs;
  if (focusLocation?.status === "unsupported") {
    return { kind: "focus-unsupported" };
  }
  if (focusLocation) {
    const { target } = focusLocation;
    switch (target.kind) {
      case "browser":
        return { kind: "focus-browser", target };
      case "terminal":
        return { kind: "focus-terminal", target };
      case "desktop":
        return { kind: "focus-desktop", target };
      case "dashboard":
        return { kind: "focus-dashboard", target };
    }
  }
  if (loginNeeded(inputs)) {
    return { kind: "login" };
  }
  if (documentMode?.kind === "approval") {
    return inputs.gatewayToConfirm
      ? { kind: "approval-blocked" }
      : { kind: "approval", approvalId: documentMode.approvalId ?? "" };
  }
  if (documentMode) {
    return { kind: "question", questionId: documentMode.questionId ?? "" };
  }
  return lacksAccess(inputs) ? { kind: "no-access" } : { kind: "shell" };
}

/** A connection that comes back by itself keeps the shell; everything else needs the person. */
function loginNeeded(inputs: ShellRootInputs): boolean {
  const { snapshot, documentMode, loginPinned } = inputs;
  const { phase } = snapshot;
  if (
    phase === "connected" ||
    phase === "reconnecting" ||
    phase === "reload-required" ||
    inputs.remoteIngress ||
    (inputs.connectionRoute && inputs.hasStoredDeviceToken)
  ) {
    return false;
  }
  if (documentMode !== null) {
    return true;
  }
  const firstConnect =
    snapshot.lastError === null &&
    ((inputs.startupPending && phase === "stopped") ||
      phase === "starting" ||
      (phase === "connecting" && !loginPinned));
  const retriesItself =
    !loginPinned &&
    !inputs.rosterRetired &&
    !snapshot.lastErrorAuthReason &&
    (snapshot.reconnectAt !== undefined ||
      (phase === "connecting" &&
        (snapshot.lastErrorCode === null || snapshot.lastErrorCode === "GATEWAY_BUSY")));
  return !firstConnect && !retriesItself;
}

function lacksAccess({ snapshot, connectionRoute }: ShellRootInputs): boolean {
  const auth = snapshot.hello?.auth ?? null;
  return (
    snapshot.phase === "connected" &&
    !connectionRoute &&
    !hasOperatorSelfReadAccess(auth) &&
    !hasOperatorApprovalsAccess(auth) &&
    !hasOperatorPairingAccess(auth)
  );
}
