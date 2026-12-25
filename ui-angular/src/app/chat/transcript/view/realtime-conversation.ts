import { computed, type Signal } from "@angular/core";
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import {
  createTranscriptMemo,
  transcriptArraysEqual,
} from "@ui/pages/chat/components/chat-transcript-memo.ts";
import { createParkedProjection } from "../../../pages/chat/platform/parked-projection";
import type { TranscriptProps, TranscriptRealtimeEntries } from "../engine/transcript-props";

const persistedMessageIds = createTranscriptMemo<Set<string | null>>();

export type RealtimeConversationBlock = {
  /** The message the words were spoken after: null for before all, undefined for after all. */
  readonly afterMessageId: string | null | undefined;
  readonly content: TranscriptRealtimeEntries;
};

/**
 * What was said in a voice Talk and is not in the transcript yet, in blocks between messages.
 * Angular version of ui/src/pages/chat/components/chat-realtime-controls.ts.
 */
export function projectRealtimeConversation(
  props: Pick<
    TranscriptProps,
    "assistantName" | "userName" | "messages" | "readRealtimeTalkConversation"
  >,
  presented: () => boolean,
): { hasEntries: Signal<boolean>; blocks: Signal<readonly RealtimeConversationBlock[]> } {
  const entries = createParkedProjection(
    () =>
      (props.readRealtimeTalkConversation?.() ?? []).filter(
        (entry) =>
          !entry.transcriptId ||
          !persistedMessageIds(
            props.messages,
            [],
            () => new Set(props.messages.map(persistedMessageEntryId)),
          ).has(entry.transcriptId),
      ),
    presented,
  );
  const anchors = computed(() => [...new Set(entries().map((entry) => entry.afterMessageId))], {
    equal: transcriptArraysEqual,
  });
  return {
    hasEntries: computed(() => entries().length > 0),
    blocks: computed(() =>
      anchors().map((afterMessageId) => ({
        afterMessageId,
        content: {
          kind: "realtime",
          assistantName: props.assistantName,
          userName: props.userName,
          get entries() {
            return entries().filter((entry) => entry.afterMessageId === afterMessageId);
          },
        },
      })),
    ),
  };
}
