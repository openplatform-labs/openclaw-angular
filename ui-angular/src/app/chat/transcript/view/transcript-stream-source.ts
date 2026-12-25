import { computed, type Signal } from "@angular/core";
import {
  buildCachedChatItems,
  findLiveStreamIndex,
  getChatItemsGeneration,
} from "@ui/pages/chat/chat-thread.ts";
import { isVisibleChatStream } from "@ui/pages/chat/components/chat-position-projection.ts";
import { projectThreadMediaMessages } from "@ui/pages/chat/components/chat-thread-media-gallery.ts";
import { createParkedProjection } from "../../../pages/chat/platform/parked-projection";
import { prepareChatStreamRender } from "../engine/message-markdown-model";
import type { TranscriptLiveStream } from "../engine/transcript-props";

type BuildInput = Parameters<typeof buildCachedChatItems>[0];

/**
 * The chat items of one projection. `snapshot` notifies when the list changes, `live` also when
 * text is added to the reply that is being written, so that only its row renders again.
 * Angular version of ui/src/pages/chat/components/chat-transcript-stream-source.ts.
 */
export function createTranscriptStreamSource(
  input: BuildInput,
  searchFiltering: boolean,
  documentVisible: Signal<boolean>,
) {
  const source = createParkedProjection(() => {
    // The copy reads the getter of the streamed text here, inside the tracked function.
    const current = { ...input };
    const items = buildCachedChatItems(current);
    const unfiltered = searchFiltering
      ? buildCachedChatItems(
          {
            ...current,
            searchOpen: false,
            searchQuery: undefined,
            messageRecovery: undefined,
          },
          "unfiltered",
        )
      : items;
    return {
      items,
      generation: getChatItemsGeneration(items),
      threadMediaMessages: projectThreadMediaMessages(unfiltered),
    };
  }, documentVisible);
  const snapshot = computed(source, {
    equal: (previous, next) =>
      previous.items === next.items && previous.generation === next.generation,
  })();
  const liveIndex = findLiveStreamIndex(snapshot.items);
  const live = computed(() => {
    const candidate = source().items[liveIndex];
    const part = candidate?.kind === "stream" ? candidate : undefined;
    return { part, prepared: part ? prepareChatStreamRender(part) : undefined };
  });
  // A reply that gets its first visible word needs a marker in the position rail.
  computed(() => {
    const { part } = live();
    return Boolean(part && isVisibleChatStream(part));
  })();
  return {
    snapshot,
    live,
    resolveLiveStream: (part: TranscriptLiveStream): TranscriptLiveStream => {
      const current = live().part;
      return current?.key === part.key ? current : part;
    },
    liveReplyMissesSearch: () =>
      live().part !== undefined &&
      !input.searchQuery?.matchesStreams?.(source().items, prepareChatStreamRender),
  };
}
