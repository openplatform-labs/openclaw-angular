import { computed, untracked } from "@angular/core";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { forwardChatWheelToTranscript } from "@ui/pages/chat/chat-scroll-input.ts";
import {
  isImageLightboxEvent,
  openInlineChatImage,
} from "@ui/pages/chat/components/chat-image-lightbox.ts";
import { toggleTranscriptSearch } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { ComposerElement } from "../composer-state";
import type { ChatViewElements } from "./chat-view-elements";
import type { ChatViewFrame } from "./chat-view-frame";

/** The button that shows the newest message. */
export type ScrollToLatest = {
  /** New messages came while the user reads older ones. Otherwise the button is inert. */
  readonly visible: boolean;
  readonly label: string;
};

/** Pointer, wheel and keys of the whole conversation. Port of ui/src/pages/chat/chat-view.tsx. */
export function createChatInteractions(options: {
  frame: ChatViewFrame;
  elements: ChatViewElements;
  composer: Pick<ComposerElement, "composing">;
}) {
  const { frame, elements, composer } = options;
  const { props } = frame;
  const read = () => untracked(props);
  const openImage = (event: Event) => openInlineChatImage(event, frame.openImage);
  const focusAnyComposer = () => elements.focusComposer(true);

  const toggleSearch = (origin: EventTarget | null) =>
    toggleTranscriptSearch(read().paneId, () => {
      if (!(origin instanceof HTMLElement) || !origin.isConnected) {
        focusAnyComposer();
      } else if (origin instanceof HTMLTextAreaElement) {
        focusComposerInput(origin, { preventScroll: true });
      } else {
        origin.focus({ preventScroll: true });
      }
    });

  return {
    /** The link that skips the messages. Undefined where the user can only propose a message. */
    skipToComposer: computed(() =>
      props().suggestionComposer ? undefined : { label: t("chat.actions.skipToComposer") },
    ),
    onSkipToComposer: (event: Event): void => {
      event.preventDefault();
      focusAnyComposer();
    },

    scrollToLatest: computed((): ScrollToLatest => ({
      visible: props().showNewMessages,
      label: t("chat.actions.scrollToLatest"),
    })),
    onScrollToLatest: (button: HTMLButtonElement): void => {
      const transcript = elements.transcript.read();
      // The button becomes inert, which would drop the focus.
      if (transcript && transcript.ownerDocument.activeElement === button) {
        transcript.focus({ preventScroll: true });
      }
      read().onScrollToBottom({ smooth: true });
    },

    /** For what stands over or beside the transcript, so that the wheel scrolls it there too. */
    onWheel: (event: WheelEvent): void =>
      forwardChatWheelToTranscript(event, untracked(read().transcript.scrollElement)),
    onClick: (event: Event): void => void openImage(event),
    onKeydown: (event: KeyboardEvent): void => {
      if (isImageLightboxEvent(event)) {
        return;
      }
      if ((event.key === "Enter" || event.key === " ") && openImage(event)) {
        return;
      }
      const chat = read();
      if (
        event.key === "Escape" &&
        chat.replyTarget &&
        !event.defaultPrevented &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !untracked(composer.composing)
      ) {
        event.preventDefault();
        chat.onClearReply?.();
        return;
      }
      if (matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.transcriptSearch, event)) {
        event.preventDefault();
        toggleSearch(event.target);
      }
    },
  };
}

export type ChatInteractions = ReturnType<typeof createChatInteractions>;
