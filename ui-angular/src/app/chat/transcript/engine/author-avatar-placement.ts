/**
 * Substitute for the logic of ui/src/pages/chat/components/chat-author-avatar.ts, whose other
 * exports are Solid views.
 */
export function resolveChatDefaultAvatarPlacement(
  isDirectSession: boolean,
  userId?: string | null,
): "footer" | "gutter" {
  return isDirectSession && !userId ? "footer" : "gutter";
}
