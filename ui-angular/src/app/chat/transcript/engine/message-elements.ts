export type MessageElementRef = (element?: Element) => void;

/**
 * Substitute for ui/src/pages/chat/components/chat-transcript-message-elements.ts: the mounted
 * element of every message, by message key. Rows reach it through `TranscriptRowContext`.
 */
export function createTranscriptMessageElements(
  entryRefFor: (key: string) => MessageElementRef | undefined,
) {
  const mounted = new Map<string, HTMLElement>();
  let changed: ((previous: HTMLElement | undefined) => void) | undefined;
  let prepareLayout: (() => (() => void) | undefined) | undefined;
  return {
    prepareInitialLayout: () => prepareLayout?.(),
    get elements(): ReadonlyMap<string, HTMLElement> {
      return mounted;
    },
    /** Call the result with the element when it is mounted and without one when it is removed. */
    forKey(key: string): MessageElementRef {
      let registered: HTMLElement | undefined;
      return (element) => {
        const previous = mounted.get(key);
        const current = element instanceof HTMLElement ? element : undefined;
        if (!current && previous !== registered) {
          return;
        }
        registered = current;
        entryRefFor(key)?.(element);
        if (current) {
          mounted.set(key, current);
        } else {
          mounted.delete(key);
        }
        if (previous !== current) {
          changed?.(previous);
        }
      };
    },
    subscribe(
      listener: (previous: HTMLElement | undefined) => void,
      prepare?: typeof prepareLayout,
    ): () => void {
      changed = listener;
      prepareLayout = prepare;
      return () => {
        changed = undefined;
        prepareLayout = undefined;
      };
    },
    dispose(): void {
      mounted.clear();
      changed = undefined;
      prepareLayout = undefined;
    },
  };
}

export type TranscriptMessageElements = ReturnType<typeof createTranscriptMessageElements>;
