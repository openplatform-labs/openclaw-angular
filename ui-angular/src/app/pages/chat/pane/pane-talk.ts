import type { DestroyRef, Signal } from "@angular/core";
import { computed } from "@angular/core";
import {
  dismissRealtimeTalkError,
  stopChatRealtimeTalk,
  type ChatRealtimeState,
  type ChatRealtimeView,
} from "@ui/pages/chat/chat-realtime.ts";
import type { RealtimeTalkConversationState } from "@ui/pages/chat/talk/conversation-state.ts";
import { storeSignal } from "../../../core/state/store-signal";

type TalkSnapshot = ChatRealtimeState["realtimeTalk"]["snapshot"];

/** Voice Talk of one pane. A failure ends in status "error" with the reason in `detail`. */
export interface PaneTalk {
  readonly view: Signal<Readonly<ChatRealtimeView>>;
  /** What was said, in order. Shown below the transcript while Talk is on. */
  readonly captions: Signal<RealtimeTalkConversationState["entries"]>;
  /** Set after the chosen microphone failed: starts again with the system default. */
  readonly useSystemMicrophone: Signal<(() => Promise<void>) | null>;
  /** The voices of the running session. */
  readonly voices: Signal<TalkSnapshot["realtimeTalkVoiceController"]>;
  /** Starts Talk, or ends the running one. `playback` was opened by the user's gesture. */
  toggle(...args: Parameters<ChatRealtimeState["toggleRealtimeTalk"]>): Promise<void>;
  toggleCamera(): Promise<void>;
  switchCamera(): Promise<void>;
  dismissError(): void;
  /** Ends Talk because the pane or its connection goes away, without a farewell. */
  stop(options?: Parameters<typeof stopChatRealtimeTalk>[1]): void;
}

export function createPaneTalk(host: ChatRealtimeState, destroyRef: DestroyRef): PaneTalk {
  const store = host.realtimeTalk;
  const snapshot = storeSignal(store, () => store.snapshot, { equal: Object.is, destroyRef });
  return {
    view: snapshot,
    captions: computed(() => snapshot().realtimeTalkConversationState.entries),
    useSystemMicrophone: computed(() => snapshot().realtimeTalkUseSystemDefault),
    voices: computed(() => snapshot().realtimeTalkVoiceController),
    toggle: (playback) => host.toggleRealtimeTalk(playback),
    toggleCamera: () => host.toggleRealtimeTalkCamera(),
    switchCamera: () => host.switchRealtimeTalkCamera(),
    dismissError: () => dismissRealtimeTalkError(host),
    stop: (options) => stopChatRealtimeTalk(host, options),
  };
}
