import { signal } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";

type FailedReplyActions = typeof import("@ui/pages/chat/chat-pane-run-recovery.ts");

const actions = signal<FailedReplyActions | undefined>(undefined);

/**
 * Substitute for ui/src/pages/chat/chat-failed-reply-loader.ts. Undefined until a failed reply
 * is first shown, because only then does the pane need its recovery actions.
 */
export const readFailedReply = actions.asReadonly();

/** The failed-reply view calls this when it is created. */
export async function loadFailedReply(): Promise<void> {
  if (!actions()) {
    actions.set(
      await retryControlUiImport(() => import("@ui/pages/chat/chat-pane-run-recovery.ts")),
    );
  }
}
