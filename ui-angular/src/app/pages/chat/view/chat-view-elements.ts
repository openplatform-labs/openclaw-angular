import { composerInputFocusElement } from "@ui/lib/composer-input.ts";
import type { ComposerElementPort } from "../composer-state";
import { connectedElementRef } from "../pane/substitutes/element-ref";

/** The elements of a conversation that focus moves between. Its views register them. */
export type ChatViewElements = ReturnType<typeof createChatViewElements>;

export function createChatViewElements(options: {
  composer: Pick<ComposerElementPort, "textarea">;
}) {
  const transcript = connectedElementRef<HTMLDivElement>();
  const retry = connectedElementRef<HTMLButtonElement>();
  const replacementComposer = connectedElementRef<HTMLElement>();
  const footer = connectedElementRef<HTMLElement>();
  let onTranscript: (() => void) | undefined;

  return {
    /** The element with role "log" that scrolls. */
    transcript: {
      read: transcript.read,
      bind: (element: HTMLDivElement): (() => void) => {
        const release = transcript.bind(element);
        if (onTranscript) {
          queueMicrotask(onTranscript);
        }
        return release;
      },
    },
    /** Tells when a transcript appears, until another listener or none is set. */
    whenTranscriptAppears: (listener: (() => void) | undefined): void => {
      onTranscript = listener;
    },
    /** The button that shows the newest message. */
    scrollToLatest: connectedElementRef<HTMLButtonElement>(),
    /** "Try again" of a history that could not be read. */
    retry,
    /** The box around the conversation: it holds the focus while there is nothing else. */
    frame: connectedElementRef<HTMLElement>(),
    footer,
    /** What a plugin shows instead of the composer. */
    replacementComposer,

    focusComposer: (replacement = false): void => {
      const { textarea } = options.composer;
      const target =
        (replacement ? replacementComposer.read() : null) ??
        (textarea && composerInputFocusElement(textarea));
      if (target) {
        target.focus({ preventScroll: true });
        return;
      }
      const fallback = footer.read();
      fallback?.setAttribute("tabindex", "-1");
      fallback?.focus({ preventScroll: true });
    },
    /** On `focusout` of the footer. */
    releaseFooter: (): void => footer.read()?.removeAttribute("tabindex"),
    focusConversation: (): void => {
      const log = transcript.read();
      const target = retry.read() ?? (log?.role === "log" ? log : null);
      target?.focus({ preventScroll: true });
    },
  };
}
