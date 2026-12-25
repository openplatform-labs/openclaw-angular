import { computed } from "@angular/core";
import {
  SESSION_COMMUNICATION_MODES,
  type EffectiveSessionCommunicationPolicy,
  type SessionCommunicationPolicy,
} from "@openclaw/gateway-protocol/session-communication";
import type {
  SessionMenuActions,
  SessionMenuActionsState,
} from "@ui/components/session-menu-actions.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { CommunicationControls, SessionMenuEntry } from "./session-menu.types";

registerEnglishCatalog(registerSessionMenuEnglish);

const DIRECTIONS = ["send", "receive"] as const;

/** Whether a session may write to other sessions and get messages from them. */
export function createSessionCommunicationEntries(
  actions: Pick<
    SessionMenuActions,
    "actionDisabled" | "actionExtraDisabled" | "advanced" | "handleSelect"
  >,
  readState: () => Pick<SessionMenuActionsState, "actionDisabledReasons">,
): () => readonly SessionMenuEntry[] {
  const settings = computed(
    (): {
      policy?: SessionCommunicationPolicy;
      effective?: EffectiveSessionCommunicationPolicy;
    } => {
      const { session } = actions.advanced.communicationState();
      return { policy: session.communication, effective: session.effectiveCommunication };
    },
  );
  const reason = () => readState().actionDisabledReasons["set-communication"];
  const disabled = () =>
    !settings().effective ||
    actions.actionDisabled("set-communication", actions.actionExtraDisabled("set-communication"));

  const controls = computed((): CommunicationControls => {
    const { effective, policy } = settings();
    return {
      title: t("sessionsView.communication.title"),
      rows: DIRECTIONS.map((direction) => ({
        direction,
        label: t(`sessionsView.communication.${direction}`),
        title: reason(),
        choices: SESSION_COMMUNICATION_MODES.map((mode) => {
          const selected = effective?.[direction] === mode;
          return {
            mode,
            label: t(`sessionsView.communication.${mode}`),
            selected,
            disabled: disabled(),
            title:
              reason() ??
              (selected && policy?.[direction] === undefined
                ? t("sessionsView.communication.default")
                : undefined),
            select: () => void actions.handleSelect(`communication:${direction}:${mode}`),
          };
        }),
      })),
    };
  });
  const readError = computed((): string | undefined => {
    try {
      actions.advanced.read();
      return undefined;
    } catch (error) {
      return formatUiError(error);
    }
  });

  return computed((): readonly SessionMenuEntry[] => {
    const { policy } = settings();
    const error = readError();
    return [
      { kind: "communication", id: "communication-controls", controls: controls() },
      ...(policy?.send !== undefined || policy?.receive !== undefined
        ? [
            {
              id: "communication:reset",
              label: t("common.reset"),
              disabled: disabled(),
              title: reason() ?? t("sessionsView.communication.resetDescription"),
            },
          ]
        : []),
      ...(error
        ? [
            {
              kind: "message" as const,
              id: "settings-error",
              role: "alert" as const,
              label: error,
            },
            { id: "reload-settings", label: t("common.retry"), closeOnSelect: false },
          ]
        : []),
    ];
  });
}
