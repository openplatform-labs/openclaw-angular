import { computed, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { resolveCloudWorkerStopAction } from "@ui/components/cloud-worker-stop.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import {
  repositorySessionNeedsWorker,
  sessionPlacementRetry,
} from "@ui/components/session-placement-action.ts";
import { registerSessionMachineEnglish } from "@ui/i18n/locales/en-session-machine.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  hasOfflineChatDevice,
  resolveChatPaneWorkerPresentation,
  showsChatMachineMenu,
} from "@ui/pages/chat/chat-pane-placement.ts";
import type { PanePlacementControl } from "../../contracts/pane-session-features";

registerEnglishCatalog(registerSessionMachineEnglish);

export type ChatPanePlacementProps = PanePlacementControl;

export type ChatMachineAction = {
  readonly id: "move" | "recover" | "reclaim";
  readonly visible: boolean;
  readonly className: string;
  readonly destructive: boolean;
  readonly disabledReason: string | undefined;
  readonly icon: IconName;
  readonly label: string;
  readonly onClick: (() => void) | undefined;
};

export type ChatMachinePresentation = NonNullable<ReturnType<typeof chatMachinePresentation>>;

/** Where the session runs, in words, and what can be done about it. Null without a session. */
export function chatMachinePresentation(props: ChatPanePlacementProps) {
  const { session } = props;
  if (!session) {
    return null;
  }
  const { placement, placementMove } = session;
  const placementState = placement?.state ?? "local";
  const dispatchRequired = repositorySessionNeedsWorker(session);
  const retry = sessionPlacementRetry(session);
  const workerPlacement =
    placement && placement.state !== "local" && placement.state !== "requested"
      ? placement
      : undefined;
  const providerId = workerPlacement?.providerId;
  const profileId = workerPlacement?.profileId;
  const environmentId = workerPlacement?.environmentId;
  const active = placement?.state === "active" ? placement : undefined;
  const deviceOffline = hasOfflineChatDevice(session);
  const workspaceResultReconciling =
    (placement?.state === "active" || placement?.state === "draining") &&
    placement.workspaceResultReconciling === true;
  const restartable = placement?.state === "failed" && placement.recoveryAction === "restart";
  const worker = resolveChatPaneWorkerPresentation(session, props.placementStartupStatus);
  const age = formatRelativeTimestamp(placement?.stateChangedAtMs, { fallback: "" });
  const destructiveMove = retry ? retry.abandonSource === true : deviceOffline;
  const actions: readonly ChatMachineAction[] = [
    {
      id: "move",
      visible:
        placementState === "active" ||
        Boolean(retry) ||
        (placementState === "local" && !dispatchRequired && Boolean(props.onPlacementMove)),
      className: destructiveMove
        ? "chat-pane__placement-move session-menu__item--destructive"
        : "chat-pane__placement-move",
      destructive: destructiveMove,
      disabledReason: props.placementMoveDisabledReason,
      icon: "arrowLeftRight",
      label: t(
        retry
          ? "sessionsView.retrySessionMove"
          : deviceOffline
            ? "sessionsView.continueOnGatewayMenu"
            : "sessionsView.moveSession",
      ),
      onClick: props.onPlacementMove,
    },
    {
      id: "recover",
      visible: dispatchRequired || restartable,
      className: "chat-pane__placement-recovery",
      destructive: false,
      disabledReason: props.placementRecoveryDisabledReason,
      icon: "monitor",
      label: t(dispatchRequired ? "sessionsView.chooseWorker" : "sessionsView.restartSession"),
      onClick: props.onPlacementRecover,
    },
    {
      id: "reclaim",
      visible: Boolean(resolveCloudWorkerStopAction(placement)),
      className: "session-menu__item--destructive chat-pane__placement-reclaim",
      destructive: true,
      disabledReason: props.placementReclaimDisabledReason,
      icon: "stop",
      label: worker.stopLabel,
      onClick: props.onPlacementReclaim,
    },
  ];
  const machineIcon: IconName =
    active?.runner?.kind === "device" || placementState === "local" ? "monitor" : "cloud";
  return {
    showPlacementMenu: showsChatMachineMenu(session),
    machineName:
      props.machineName ||
      environmentId ||
      (placementState === "local" ? t("sessionsView.moveSessionGatewayTarget") : worker.label),
    machineIcon,
    label:
      moveLabel(session, props) ??
      (deviceOffline
        ? t("sessionsView.deviceOffline")
        : workspaceResultReconciling ||
            placementState === "draining" ||
            placementState === "reconciling"
          ? t("sessionsView.syncingCloudFiles")
          : dispatchRequired
            ? t("sessionsView.repositoryWorkerRequiredLabel")
            : worker.label),
    /** What is wrong, or a state that has no facts to show. */
    exceptionState: placementMove?.error
      ? placementMove.error
      : dispatchRequired ||
          placementState === "active" ||
          Boolean(providerId || profileId || environmentId)
        ? undefined
        : `${placementState}${age ? ` · ${age}` : ""}`,
    providerId,
    profileId,
    environmentId,
    placementState,
    age,
    inferenceWorker: active?.inference === "worker",
    diskSpace: active?.diskSpace,
    deviceOffline,
    workspaceResultReconciling,
    /** When the files began to be brought back. */
    syncElapsed:
      placement?.state === "draining" || placement?.state === "reconciling"
        ? placement.stateChangedAtMs
        : undefined,
    actions,
  };
}

function moveLabel(session: GatewaySessionRow, props: ChatPanePlacementProps): string | undefined {
  const { placement, placementMove } = session;
  if (placementMove?.error) {
    return t("sessionsView.moveSessionFailed");
  }
  if (placementMove) {
    const { target } = placementMove;
    const name =
      target.kind === "gateway"
        ? t("sessionsView.moveSessionGatewayTarget")
        : target.kind === "profile"
          ? target.profileId
          : target.kind === "device"
            ? target.deviceId
            : undefined;
    if (name) {
      return t("sessionsView.movingSession", { target: name });
    }
  }
  if (props.placementRestarting) {
    return t(
      session.repositoryWorkspaceId && placement?.state !== "failed"
        ? "sessionsView.dispatchingSession"
        : "sessionsView.restartingSession",
    );
  }
  return props.placementMoving ? t("sessionsView.movingSessionGeneric") : undefined;
}

/** The same as a signal, for components and for the details of a session. */
export const createChatMachinePresentation = (
  props: () => ChatPanePlacementProps | undefined,
): Signal<ChatMachinePresentation | null> =>
  computed(() => chatMachinePresentation(props() ?? { session: undefined }));

/** What the environment section of the details shows about the computer of the session. */
export function createChatEnvironmentPlacement(
  selectedSession: () => ChatPanePlacementProps["session"],
  placementOverride: () => ChatPanePlacementProps | undefined,
): {
  readonly placement: Signal<ChatPanePlacementProps>;
  readonly machine: Signal<ChatMachinePresentation | null>;
  /** Undefined unless a machine other than the gateway runs the session. */
  readonly host: Signal<string | undefined>;
} {
  const placement = computed((): ChatPanePlacementProps => ({
    session: selectedSession(),
    ...placementOverride(),
  }));
  const machine = createChatMachinePresentation(placement);
  return {
    placement,
    machine,
    host: computed(() => {
      const view = machine();
      return view?.showPlacementMenu && view.environmentId ? view.machineName : undefined;
    }),
  };
}
