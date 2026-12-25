import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isSessionRunVisuallyActive } from "@ui/lib/session-run-state.ts";
import { readComposerRunProgress } from "@ui/pages/chat/chat-run-working.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";

registerEnglishCatalog(registerChatComposerEnglish);

export type ComposerRunStatusProps = Pick<
  ChatComposerProps,
  | "assistantName"
  | "queue"
  | "runActive"
  | "runStatus"
  | "sending"
  | "sessionKey"
  | "startupStatus"
  | "stream"
  | "waitingApproval"
>;

export interface ComposerRunStatus {
  /** For a polite live region. Empty while there is nothing to tell. */
  readonly announcement: string;
  /** A stopped run of a local model may go on for a while. Stands above the composer. */
  readonly cancellationCaveat: string | null;
}

const QUIET: ComposerRunStatus = { announcement: "", cancellationCaveat: null };

/** Port of the run status in ui/src/pages/chat/components/chat-composer-frame.ts. */
export function resolveComposerRunStatus(props: ComposerRunStatusProps): ComposerRunStatus {
  const { submittedProgress, sendingForCurrentSession, runWorking } =
    readComposerRunProgress(props);
  const active = isSessionRunVisuallyActive(
    sendingForCurrentSession || runWorking,
    props.startupStatus?.phase,
  );
  if (active) {
    const name = props.assistantName || "OpenClaw";
    const announcement = props.waitingApproval
      ? t("chat.waitingForApproval")
      : props.stream !== null
        ? t("chat.composer.responding", { name })
        : sendingForCurrentSession || submittedProgress
          ? t("chat.composer.sendingMessage")
          : t("chat.composer.working", { name });
    return { announcement, cancellationCaveat: null };
  }
  const { runStatus } = props;
  if (!runStatus) {
    return QUIET;
  }
  if (runStatus.phase === "interrupted" && runStatus.localModelMayStillBeFinishing) {
    return {
      announcement: "",
      cancellationCaveat: t("chat.composer.localCancellationCaveat"),
    };
  }
  return {
    announcement: t(
      runStatus.phase === "done" ? "chat.composer.runDone" : "chat.composer.runInterrupted",
    ),
    cancellationCaveat: null,
  };
}
