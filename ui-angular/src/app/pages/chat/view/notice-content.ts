import type {
  SessionPlacementDiskSpace,
  SessionPlacementWorkerRuntimeInstall,
} from "@openclaw/gateway-protocol";
import { hasTerminalControl } from "@openclaw/terminal-core/safe-text";
import { shellEscapeBackslash as shellQuote } from "@openclaw-src/shared/shell-quote.js";
import { formatWebUiIconErrorText } from "@ui/components/error-presentation.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerNewSessionRuntimeEnglish } from "@ui/i18n/locales/en-new-session-runtime.ts";
import type { ApplicationPlacementStartupStatus } from "@ui/app/session-placement-startup.ts";
import { formatBytes } from "@ui/lib/agents/display.ts";
import { findChatSubmissionMessage } from "@ui/lib/chat/history-message-identity.ts";
import { formatUiErrorDetails } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isChatSendReconnecting } from "@ui/pages/chat/chat-send-presentation.ts";
import {
  isProviderPolicyError,
  type ProviderPolicyNotice,
} from "@ui/pages/chat/tool-stream-contract.ts";
import {
  visibleWorkspaceConflictPaths,
  workspaceConflictCount,
  workspaceConflictPathForDisplay,
  type WorkspaceResultConflict,
} from "@ui/pages/chat/workspace-conflict.ts";
import type { TranscriptSendActions } from "../../../chat/transcript/engine";
import { toastCopy, type ToastCopy } from "../../../core/toasts/toast-copy";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerNewSessionRuntimeEnglish);

/** A fact about the session. `role`: how a screen reader announces it. */
export type StatusNotice = {
  readonly tone: "info" | "warn" | "danger";
  readonly role: "alert" | "status";
  readonly title: string;
  readonly body: string;
  /** For a body that is cut off. */
  readonly tooltip?: string;
};

export type NoticeAction = {
  readonly label: string;
  readonly title?: string;
  readonly primary?: boolean;
  readonly run: () => void;
};

/** Something failed. It has the role "alert". */
export type ErrorNotice = {
  readonly title: ToastCopy["title"];
  readonly description: string | undefined;
  /** The whole error, for `app-error-details`. Undefined when it says no more than the title. */
  readonly detail: unknown;
  readonly detailLabel: string;
  readonly copyText: string;
  readonly copyLabel: string;
  readonly actions: readonly NoticeAction[];
  readonly dismissLabel: string;
  readonly onDismiss?: () => void;
};

function statusNotice(tone: StatusNotice["tone"], title: string, body: string): StatusNotice {
  return { tone, role: tone === "danger" ? "alert" : "status", title, body };
}

const oneLine = (text: string) => text.trim().replace(/\s+/gu, " ");

export function errorNotice(options: {
  error: string;
  detail?: unknown;
  /** `error` as the user may read it. */
  displayError?: string;
  summary?: string;
  actions?: readonly NoticeAction[];
  onDismiss?: () => void;
}): ErrorNotice {
  const { error, detail, actions = [], onDismiss } = options;
  const diagnostic =
    detail === undefined
      ? (options.displayError ?? formatWebUiIconErrorText(error))
      : formatUiErrorDetails(detail);
  const source = detail === undefined ? diagnostic : error;
  const message = options.summary ?? (source.trim().split(/\r?\n/u)[0]?.trim() || error);
  const preview = oneLine(message);
  const saysMore =
    oneLine(diagnostic) !== preview &&
    diagnostic.split("\n").some((line) => oneLine(line) !== "" && oneLine(line) !== preview);
  return {
    ...toastCopy({ message, severity: "error" }),
    detail: saysMore ? (detail ?? diagnostic) : undefined,
    detailLabel: t("chat.errorDetails"),
    copyText: formatUiErrorDetails(detail ?? error),
    copyLabel: t("chat.copyError"),
    actions,
    dismissLabel: t("chat.actions.dismissError"),
    onDismiss,
  };
}

export function diskSpaceNotice(
  diskSpace: SessionPlacementDiskSpace | undefined,
): StatusNotice | undefined {
  if (!diskSpace || diskSpace.status === "ok") {
    return undefined;
  }
  const { availableBytes, totalBytes, status } = diskSpace;
  const params = {
    percent: String(
      totalBytes > 0 ? Math.round(((totalBytes - availableBytes) / totalBytes) * 100) : 0,
    ),
    free: formatBytes(availableBytes),
  };
  return status === "critical"
    ? statusNotice(
        "danger",
        t("chat.diskSpace.criticalTitle"),
        t("chat.diskSpace.criticalBody", params),
      )
    : statusNotice(
        "warn",
        t("chat.diskSpace.warningTitle"),
        t("chat.diskSpace.warningBody", params),
      );
}

export function workerRuntimeInstallNotice(
  install: SessionPlacementWorkerRuntimeInstall | undefined,
): StatusNotice | undefined {
  if (!install) {
    return undefined;
  }
  const { transferredBytes, totalBytes, phase } = install;
  const progress = {
    transferred: formatBytes(transferredBytes),
    total: formatBytes(totalBytes),
    percent: String(Math.round((transferredBytes / totalBytes) * 100)),
  };
  const notice =
    phase === "installing"
      ? statusNotice(
          "info",
          t("chat.workerRuntimeInstall.installingTitle"),
          t("chat.workerRuntimeInstall.installingBody"),
        )
      : statusNotice(
          "info",
          t("chat.workerRuntimeInstall.transferringTitle", progress),
          t("chat.workerRuntimeInstall.transferringBody", progress),
        );
  return { ...notice, tooltip: notice.body };
}

export function providerPolicyStatus(notice: ProviderPolicyNotice): StatusNotice {
  const { state } = notice;
  const model = notice.fallbackModel ?? notice.model;
  const namesModel = state !== "buffering" && state !== "blocked";
  const body =
    namesModel && !model
      ? t(
          state === "unavailable"
            ? "chat.providerPolicy.unavailableUnknownBody"
            : "chat.providerPolicy.fallbackUnknownBody",
        )
      : t(`chat.providerPolicy.${state}Body`, { model: model ?? "" });
  return statusNotice(
    isProviderPolicyError(notice) ? "danger" : "warn",
    t(`chat.providerPolicy.${state}Title`),
    body,
  );
}

export type WorkspaceConflictCommands = { readonly inspect: string; readonly takeCloud: string };

export type WorkspaceConflictNotice = {
  readonly title: string;
  /** Files that the cloud and this computer both changed: the first few. */
  readonly paths: readonly {
    readonly path: string;
    /** Undefined for a name that must not reach a terminal. */
    readonly commands: WorkspaceConflictCommands | undefined;
  }[];
  /** Says how many more there are. */
  readonly more: string | undefined;
  /** The git ref that keeps the cloud's version. */
  readonly stagedResultRef: string;
  /** An example with the first path that has commands. */
  readonly commands: WorkspaceConflictCommands | undefined;
  readonly onDismiss?: () => void;
};

/** Commands to paste into a terminal: every value is quoted, control characters are refused. */
function conflictCommands(
  { stagedResultRef }: WorkspaceResultConflict,
  path: string,
): WorkspaceConflictCommands | undefined {
  return hasTerminalControl(path)
    ? undefined
    : {
        inspect: `git show ${shellQuote(`${stagedResultRef}:${path}`)}`,
        takeCloud: `git checkout ${shellQuote(stagedResultRef)} -- ${shellQuote(
          `:(top,literal)${path}`,
        )}`,
      };
}

export function workspaceConflictNotice(
  conflict: WorkspaceResultConflict,
  onDismiss?: () => void,
): WorkspaceConflictNotice {
  const count = workspaceConflictCount(conflict);
  const { paths, remaining } = visibleWorkspaceConflictPaths(conflict);
  const example = conflict.paths.find((path) => !hasTerminalControl(path));
  return {
    title: t(count === 1 ? "chat.workspaceConflict.titleOne" : "chat.workspaceConflict.titleMany", {
      count: String(count),
    }),
    paths: paths.map((path) => ({
      path: workspaceConflictPathForDisplay(path),
      commands: conflictCommands(conflict, path),
    })),
    more:
      remaining > 0
        ? t("chat.workspaceConflict.morePaths", { count: String(remaining) })
        : undefined,
    stagedResultRef: conflict.stagedResultRef,
    commands: example === undefined ? undefined : conflictCommands(conflict, example),
    onDismiss,
  };
}

export type PlacementNoticeProps = {
  status: ApplicationPlacementStartupStatus | null | undefined;
  messages: readonly unknown[];
  connected?: boolean;
  onRetry?: () => void;
  onDiscard?: () => void;
};

/** The first message is still in the transcript as a queued one, which has its own actions. */
const hasInlineTurn = ({ status, messages }: PlacementNoticeProps) => {
  const turn = status?.initialTurn;
  return Boolean(turn && !findChatSubmissionMessage(messages, turn.sendRunId, true));
};

/** The session could not start. */
export function placementFailure(props: PlacementNoticeProps): ErrorNotice | undefined {
  const { status, onRetry, onDiscard } = props;
  if (status?.phase !== "failed") {
    return undefined;
  }
  const error = status.error ?? t("newSession.createFailed");
  const displayError = formatWebUiIconErrorText(error);
  const { discardAndReload } = status;
  if (discardAndReload) {
    return errorNotice({
      error,
      displayError,
      summary: displayError,
      actions: [
        {
          label: t("newSession.discardUnsavedAndReload"),
          primary: true,
          run: () => discardAndReload(),
        },
      ],
    });
  }
  const inline = hasInlineTurn(props);
  return errorNotice({
    error,
    displayError,
    summary: t("chat.errorStartSummary"),
    actions: [
      ...(status.retryable && onRetry && !inline
        ? [{ label: t("common.retry"), run: () => onRetry() }]
        : []),
      ...(onDiscard && !inline
        ? [
            {
              label: t("chat.queue.discard"),
              title: t("chat.queue.discardPendingMessage"),
              run: () => onDiscard(),
            },
          ]
        : []),
    ],
  });
}

/** For the view that shows the state of a sent message. */
export type ReconnectingTurn = {
  readonly status: {
    readonly id: string;
    readonly state: "waiting-reconnect";
    readonly error: string | undefined;
  };
  readonly actions: TranscriptSendActions;
};

/** The first message waits for the connection and is not in the transcript as a queued one. */
export function reconnectingTurn(props: PlacementNoticeProps): ReconnectingTurn | undefined {
  const { status, connected, onDiscard } = props;
  const turn = status?.initialTurn;
  return turn &&
    status.phase !== "failed" &&
    !hasInlineTurn(props) &&
    isChatSendReconnecting(turn.sendState, connected)
    ? {
        status: { id: turn.id, state: "waiting-reconnect", error: turn.sendError },
        actions: { connected, queuedMessageAction: { id: turn.id, onDiscard } },
      }
    : undefined;
}
