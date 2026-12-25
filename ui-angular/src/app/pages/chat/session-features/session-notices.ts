import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerChatVoiceApiKeyEnglish } from "@ui/i18n/locales/en-chat-voice-api-key.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatRunError } from "@ui/lib/chat/chat-types.ts";
import type { ParticipantApprovalNotice } from "@ui/pages/chat/session-approval-projection.ts";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatVoiceApiKeyEnglish);

const MAX_TIMEOUT_MS = 2_147_483_647;

/** True while the approval that another participant must give has not expired. */
export function pendingApproval(
  approval: Signal<Pick<ParticipantApprovalNotice, "expiresAtMs"> | null>,
): Signal<boolean> {
  const now = signal(Date.now());
  effect((onCleanup) => {
    const expiresAtMs = approval()?.expiresAtMs ?? 0;
    const remaining = expiresAtMs - Math.max(now(), Date.now());
    if (remaining > 0) {
      const timer = window.setTimeout(
        () => now.set(Date.now()),
        Math.min(remaining, MAX_TIMEOUT_MS),
      );
      onCleanup(() => window.clearTimeout(timer));
    }
  });
  return computed(() => (approval()?.expiresAtMs ?? 0) > Math.max(now(), Date.now()));
}

export type ChatGptUsageLimitKind = "business" | "consumer";

export function chatGptUsageLimitKind(
  error: ChatRunError | null | undefined,
): ChatGptUsageLimitKind | null {
  switch (error?.kind) {
    case "chatgpt_business_usage_limit":
      return "business";
    case "chatgpt_consumer_usage_limit":
      return "consumer";
    default:
      return null;
  }
}

/** What the user can do when a run failed at the usage limit of a ChatGPT plan. */
export function createUsageLimit(
  source: Signal<{ readonly sessionKey: string; readonly error: ChatRunError | null | undefined }>,
) {
  const kind = computed(() => chatGptUsageLimitKind(source().error));
  const failure = computed(() => {
    const { error, sessionKey } = source();
    return kind() && JSON.stringify([sessionKey, kind(), error?.runId]);
  });
  const closed = signal<string | null>(null);
  const copying = signal(false);
  const copyState = signal<"idle" | "copied" | "failed">("idle");
  return {
    /** Shown once by itself for each failed run. */
    open: computed(() => failure() !== null && failure() !== closed()),
    /** The run whose message can open the explanation again. */
    runId: computed(() => (kind() ? source().error?.runId : undefined)),
    close: () => closed.set(untracked(failure)),
    reopen: () => closed.set(null),
    view: computed(() => {
      const plan = kind();
      return (
        plan && {
          title: t("chat.usageLimit.title"),
          body: t(
            plan === "business" ? "chat.usageLimit.businessBody" : "chat.usageLimit.consumerBody",
          ),
          /** Text for the administrator of a business plan. */
          request: plan === "business" ? t("chat.usageLimit.request") : null,
          manageUrl: plan === "consumer" ? "https://chatgpt.com/settings/usage" : null,
          copying: copying(),
          copyState: copying() ? ("idle" as const) : copyState(),
        }
      );
    }),
    copyRequest: async (): Promise<void> => {
      if (untracked(copying)) {
        return;
      }
      copying.set(true);
      try {
        copyState.set((await copyToClipboard(t("chat.usageLimit.request"))) ? "copied" : "failed");
      } finally {
        copying.set(false);
      }
    },
  };
}

export type VoiceApiKeyUse = "talk" | "dictation" | "voice" | "speech" | "recording";

/** Says which API key a voice feature needs. */
export function voiceApiKeyMessage(kind: VoiceApiKeyUse, provider: string): string {
  const apiKey =
    provider === "openai"
      ? t("chat.voiceApiKey.openaiKey")
      : t("chat.voiceApiKey.providerKey", { provider: providerDisplayLabel(provider) });
  return t(`chat.voiceApiKey.${kind}`, { apiKey });
}
