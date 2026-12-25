import type { RecoveryEntry, RecoveryHost } from "@ui/pages/chat/chat-outbox-recovery-contract.ts";
import { parseStoredChatOutboxScope, storedChatOutboxScopeKey } from "@ui/lib/chat/outbox-store.ts";
import { formatDateTimeMs } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { resolveStoredUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";

export interface ChatOutboxRecoveryRow {
  /** Stable across refreshes; use it to track rows. */
  readonly key: string;
  readonly entry: RecoveryEntry;
  readonly kind: "queued" | "draft";
  readonly kindLabel: string;
  readonly preview: string;
  /** "Updated ..." text, or empty when the time is unknown. */
  readonly updatedLabel: string;
  /** Where the input came from, or empty when it belongs to the open chat. */
  readonly sourceLabel: string;
}

function attachmentsText(names: readonly string[]): string {
  return names.length ? t("chat.outboxRecoveryAttachments", { files: names.join(", ") }) : "";
}

export function recoveryChatName(host: RecoveryHost, sessionKey: string): string {
  const row = host.sessionsResult?.sessions.find((session) => session.key === sessionKey);
  return resolveSessionDisplayName(sessionKey, row);
}

export function recoveryPreview(entry: RecoveryEntry): string {
  const text =
    "id" in entry
      ? entry.session.draft || entry.session.queue?.find((item) => item.text.trim())?.text
      : entry.text;
  if (text?.trim()) {
    return text.trim();
  }
  const attachments =
    "id" in entry
      ? (entry.session.queue ?? [])
          .flatMap((item) => item.attachments ?? [])
          .map((attachment) => attachment.fileName ?? attachment.mimeType)
      : entry.attachmentNames;
  if (attachments.length) {
    return attachmentsText(attachments);
  }
  const { goalMode, replyTarget } = "id" in entry ? entry.session : entry;
  if (goalMode) {
    return t("chat.outboxRecoveryGoal");
  }
  return replyTarget
    ? t("chat.outboxRecoveryReply", { text: replyTarget.text })
    : t("chat.outboxRecoveryQueued");
}

/** Everything the saved copy holds, shown in the confirm dialogs. */
export function recoveryDetails(entry: RecoveryEntry): string {
  const session = "id" in entry ? entry.session : null;
  const text = "id" in entry ? entry.session.draft : entry.text;
  const { goalMode, replyTarget } = "id" in entry ? entry.session : entry;
  return [
    text?.trim(),
    goalMode ? t("chat.outboxRecoveryGoal") : "",
    replyTarget ? t("chat.outboxRecoveryReply", { text: replyTarget.text }) : "",
    attachmentsText("id" in entry ? [] : entry.attachmentNames),
    ...(session?.queue ?? []).flatMap((item) => [
      item.text.trim(),
      attachmentsText(
        (item.attachments ?? []).map((attachment) => attachment.fileName ?? attachment.mimeType),
      ),
      item.attachmentStorageError ? t("chat.outboxRecoveryAttachmentMissing") : "",
    ]),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function recoveryRow(entry: RecoveryEntry, host: RecoveryHost): ChatOutboxRecoveryRow {
  const scope = parseStoredChatOutboxScope("id" in entry ? entry.sourceScopeKey : entry.scopeKey);
  const currentScope = resolveStoredUiConversationIdentity(host, host.sessionKey);
  const source =
    scope &&
    !["global", "main"].includes(scope.sessionKey) &&
    storedChatOutboxScopeKey(scope) !== storedChatOutboxScopeKey(currentScope)
      ? host.sessionsResult?.sessions.find((row) => row.key === scope.sessionKey)
      : undefined;
  const updatedAt = "id" in entry ? entry.session.updatedAt : entry.updatedAt;
  const queued = "id" in entry && Boolean(entry.session.queue?.length);
  return {
    key: "id" in entry ? `outbox:${entry.id}` : `draft:${entry.scopeKey}`,
    entry,
    kind: queued ? "queued" : "draft",
    kindLabel: t(queued ? "chat.outboxRecoveryQueued" : "chat.outboxRecoveryDraft"),
    preview: recoveryPreview(entry),
    updatedLabel:
      updatedAt > 0
        ? t("chat.outboxRecoveryUpdated", {
            time: formatDateTimeMs(updatedAt, { dateStyle: "medium", timeStyle: "short" }),
          })
        : "",
    sourceLabel: source
      ? t("chat.outboxRecoverySource", { chat: resolveSessionDisplayName(source.key, source) })
      : "",
  };
}
