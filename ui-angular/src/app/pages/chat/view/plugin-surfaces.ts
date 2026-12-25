import { computed, type Signal } from "@angular/core";
import type { ControlUiSurfaceProps } from "@openclaw-src/plugin-sdk/control-ui.js";
import type { PaneChatProps } from "../pane";

/** What a plugin gets when it draws a part of the conversation, or adds to its header. */
export type ChatPluginSurfaces = {
  readonly header: Signal<{
    readonly sessionKey: string;
    readonly agentId: string | null | undefined;
  }>;
  readonly transcript: Signal<ControlUiSurfaceProps["transcript"]>;
  readonly composer: Signal<ControlUiSurfaceProps["composer"]>;
};

export function createChatPluginSurfaces(props: Signal<PaneChatProps>): ChatPluginSurfaces {
  const send = async () => props().onSend();
  return {
    header: computed(() => ({
      sessionKey: props().sessionKey,
      agentId: props().currentAgentId,
    })),
    transcript: computed(() => {
      const { sessionKey, currentAgentId: agentId, messages, stream, loading } = props();
      return { sessionKey, agentId, messages, stream, loading };
    }),
    composer: computed(() => {
      const chat = props();
      return {
        sessionKey: chat.sessionKey,
        agentId: chat.currentAgentId,
        draft: chat.draft,
        canSend: chat.canSend && !chat.submitDisabledReason,
        sending: chat.sending,
        disabledReason: chat.submitDisabledReason ?? chat.disabledReason,
        setDraft: chat.onDraftChange,
        send,
        abort: chat.onAbort,
      };
    }),
  };
}
