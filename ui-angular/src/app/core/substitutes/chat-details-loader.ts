/**
 * Substitute for ui/src/pages/chat/components/chat-details-desktop-loader.ts. A stored session that
 * had its details open keeps the start picture until this promise settles, so it settles when the
 * code of the details is there.
 */
export async function loadChatDetailsDesktopComposition(): Promise<void> {
  const { preloadChatDetails } = await import("../../chat/details/shell/chat-details-loader");
  preloadChatDetails();
  await Promise.all([
    import("../../chat/details/shell/chat-details-desktop-composition"),
    import("../../chat/details/shell/chat-details-observers"),
    import("../../chat/details/environment/chat-details-environment-body"),
  ]);
}
