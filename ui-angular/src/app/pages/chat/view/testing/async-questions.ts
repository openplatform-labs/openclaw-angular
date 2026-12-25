import { computed, untracked, type Signal } from "@angular/core";
import {
  createAsyncQuestionPresentation,
  subscribeAsyncQuestionState,
} from "@ui/pages/chat/components/chat-async-question.ts";
import type { AsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.types.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { layerProps } from "../../../../chat/transcript/view/layer-props";
import { ownerSignal } from "../../../../core/adapters/owner-signal";
import type { PaneChatProps } from "../../pane";

/** Test support only. The questions of a conversation, without the panel that asks them. */
export function testAsyncQuestions(props: () => PaneChatProps): Signal<AsyncQuestionPresentation> {
  const state = computed(() => getTranscriptState(props().paneId));
  const revision = ownerSignal(state, {
    read: (owner) => owner.asyncQuestionRevision,
    subscribe: subscribeAsyncQuestionState,
  });
  return computed(() => {
    revision();
    const chat = props();
    const owner = state();
    return untracked(() =>
      createAsyncQuestionPresentation(owner, layerProps(chat, { queue: chat.getQueue() })),
    );
  });
}
