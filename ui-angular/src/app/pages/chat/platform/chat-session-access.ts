import { computed, inject, type Signal } from "@angular/core";
import { readChatSessionActionAccess } from "@ui/pages/chat/chat-session-action-access.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";

export type ChatSessionActionAccess = ReturnType<typeof readChatSessionActionAccess>;
export type ChatSessionActionInput = NonNullable<
  Parameters<typeof readChatSessionActionAccess>[2]
> & { hasLocalRun: boolean };

/**
 * Whether the current connection may compact, abort, rewind, fork, reset or switch branches.
 * Follows the gateway connection and every signal that `input` reads. Needs an injection context.
 */
export function chatSessionActionAccess(
  input: () => ChatSessionActionInput,
): Signal<ChatSessionActionAccess> {
  const gateway = inject(GatewayService);
  return computed(() => {
    const { hasLocalRun, ...options } = input();
    return readChatSessionActionAccess(gateway.snapshot(), hasLocalRun, options);
  });
}
