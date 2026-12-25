import { computed } from "@angular/core";
import type { AsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { presentationSignal } from "../../../chat/transcript/view/presentation-signal";
import type { ComposerElement } from "../composer-state";
import type { PaneChatProps } from "../pane";
import { createUsageLimit } from "../session-features";
import { createChatComposerProps } from "./chat-composer-props";
import { createChatFooter } from "./chat-footer";
import { createChatInteractions } from "./chat-interactions";
import { createChatNotices } from "./chat-notices";
import { createChatViewElements } from "./chat-view-elements";
import { createChatViewFrame } from "./chat-view-frame";
import { createHistoryRetry } from "./history-retry";
import { createChatPluginSurfaces } from "./plugin-surfaces";
import { createTranscriptCompanion } from "./transcript-companion";

export type ChatViewOptions = AdapterOptions & {
  /** `chatProps` of a `ChatPane`. */
  props: () => PaneChatProps;
  asyncQuestions: () => AsyncQuestionPresentation;
  /** `core.composer.element` of the pane. */
  composer: Pick<ComposerElement, "textarea" | "composing">;
};

/** All that the view of a conversation shows and does, from the props of its pane. */
export function createChatView(options: ChatViewOptions) {
  const injector = adapterInjector(createChatView, options);
  const { asyncQuestions, composer } = options;
  const props = computed(options.props);
  const presented = presentationSignal(() => props().presented, { injector });
  const elements = createChatViewElements({ composer });
  const usageLimit = createUsageLimit(
    computed(() => {
      const { sessionKey, runError: error } = props();
      return { sessionKey, error };
    }),
  );
  const frame = createChatViewFrame({
    injector,
    props,
    asyncQuestions,
    focusComposer: elements.focusComposer,
    readUsageLimitDetails: (runId) =>
      usageLimit.view() && runId === usageLimit.runId() ? usageLimit.reopen : undefined,
  });
  const footer = createChatFooter({ injector, frame, presented });
  return {
    props,
    presented,
    elements,
    frame,
    companion: createTranscriptCompanion({ injector, frame }),
    notices: createChatNotices({
      injector,
      props,
      pendingInputError: () => frame.pendingInputs()?.error,
    }),
    footer,
    composerProps: createChatComposerProps({ frame, footer, elements, presented }),
    history: createHistoryRetry({ frame, elements, presented }),
    interactions: createChatInteractions({ frame, elements, composer }),
    surfaces: createChatPluginSurfaces(props),
    usageLimit,
    /** For the dialog about the usage limit of a plan. */
    usageLimitOpen: computed(() => presented() && usageLimit.open()),
    /** The notices about the session stand beside the conversation, where its details are. */
    noticesInGutter: computed(() => Boolean(props().detailsEnabled)),
    bubbles: computed(() => Boolean(props().chatBubbleMode)),
    /** For `[style]` of the conversation. */
    widths: computed((): Record<string, string> => {
      const width = props().chatMessageMaxWidth;
      return width ? { "--chat-thread-max-width": width, "--chat-message-max-width": "100%" } : {};
    }),
  };
}

export type ChatView = ReturnType<typeof createChatView>;
