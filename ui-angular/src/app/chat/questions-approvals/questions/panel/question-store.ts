import { registerChatQuestionPanelEnglish } from "@ui/i18n/locales/en-chat-question-panel.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  QuestionPanelQuestion,
  QuestionPanelViewModel,
} from "@ui/pages/chat/components/chat-question-types.ts";

registerEnglishCatalog(registerChatQuestionPanelEnglish);

/** Where the answer to a question is stored, and which hosts may receive it. */
export interface QuestionStoreView {
  readonly requester: string;
  readonly entry: string;
  readonly reason: string | undefined;
  /** What the answer replaces. */
  readonly replacement: string | undefined;
  /** Undefined for a value that the agent can read anyway. */
  readonly hosts:
    { readonly label: string; readonly placeholder: string; readonly value: string } | undefined;
}

export function resolveQuestionStore(
  question: QuestionPanelQuestion,
  model: Pick<QuestionPanelViewModel, "agentId" | "sessionKey" | "secretStoreAllowedHostsDraft">,
): QuestionStoreView | null {
  const { secretStore: store, secretStoreExisting: existing } = question;
  if (!store) {
    return null;
  }
  const updated = existing && formatRelativeTimestamp(existing.updatedAtMs);
  return {
    requester: t("chat.questions.storeRequestedBy", {
      agent: model.agentId ?? t("common.unknown"),
      session: model.sessionKey ?? t("common.unknown"),
    }),
    entry: t("chat.questions.storeEntry", {
      name: store.name,
      kind: t(
        store.kind === "secret" ? "secretsStore.protectedSecret" : "secretsStore.agentReadable",
      ),
    }),
    reason: store.reason || undefined,
    replacement:
      existing && updated !== undefined
        ? existing.updatedBy
          ? t("chat.questions.storeReplacementBy", {
              name: store.name,
              updated,
              updatedBy: existing.updatedBy,
            })
          : t("chat.questions.storeReplacement", { name: store.name, updated })
        : undefined,
    hosts:
      store.kind === "secret"
        ? {
            label: t("secretsStore.allowedHosts"),
            placeholder: t("secretsStore.allowedHostsPlaceholder"),
            value: model.secretStoreAllowedHostsDraft ?? store.allowedHosts?.join(", ") ?? "",
          }
        : undefined,
  };
}
