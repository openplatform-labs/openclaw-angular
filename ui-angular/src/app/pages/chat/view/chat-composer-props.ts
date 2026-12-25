import { computed } from "@angular/core";
import { layerProps } from "../../../chat/transcript/view/layer-props";
import type { ChatFooter } from "./chat-footer";
import type { ChatViewElements } from "./chat-view-elements";
import type { ChatViewFrame } from "./chat-view-frame";

/** For the composer: what the pane gives, with what the conversation around it decides. */
export function createChatComposerProps(options: {
  frame: ChatViewFrame;
  footer: ChatFooter;
  elements: ChatViewElements;
  presented: () => boolean;
}) {
  const { frame, footer, elements } = options;
  return computed(() => {
    const chat = frame.props();
    return layerProps(chat, {
      ...footer.progress(),
      displayQueue: frame.displayQueue(),
      composerPresented: options.presented(),
      mobileActivityPills: footer.activities(),
      // Who can only propose a message cannot talk to the agent.
      onToggleRealtimeTalk: chat.suggestionComposer ? undefined : chat.onToggleRealtimeTalk,
      onOpenImage: frame.openImage,
      getTranscriptElement: elements.transcript.read,
      getScrollToLatestElement: elements.scrollToLatest.read,
    });
  });
}

export type ChatComposerViewProps = ReturnType<ReturnType<typeof createChatComposerProps>>;
