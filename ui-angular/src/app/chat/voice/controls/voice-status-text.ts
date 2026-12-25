import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";

registerEnglishCatalog(registerChatComposerEnglish);

/** What a Talk is doing, or the detail that it gave. */
export function voiceStatusLabel(
  status: RealtimeTalkStatus | undefined,
  detail: string | null | undefined,
): string {
  return (
    detail?.trim() ||
    t(
      status === "thinking"
        ? "chat.voice.asking"
        : status === "connecting"
          ? "chat.voice.connecting"
          : "chat.voice.listening",
    )
  );
}
