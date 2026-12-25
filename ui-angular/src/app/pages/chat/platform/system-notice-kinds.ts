import * as noticeContent from "./notice-content";

/** Substitute for ui/src/pages/chat/system-notice-kinds.ts. */
export type PendingInputStatus =
  "queued" | "waitingForWorkerSetup" | "waitingForWorkspaceSync" | "cancelled";

export type NoticeContent = typeof noticeContent;

/**
 * The parsing has no view left in it, so it ships with the chat chunk and is always ready.
 * Angular has no suspension that would let a synchronous reader wait for a lazy chunk.
 */
export const loadNoticeContent = Object.assign(async (): Promise<NoticeContent> => noticeContent, {
  peek: (): NoticeContent => noticeContent,
  preload: async (): Promise<NoticeContent> => noticeContent,
});

export function readNoticeContent(): NoticeContent {
  return noticeContent;
}
