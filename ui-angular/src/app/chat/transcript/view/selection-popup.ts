import type { ApplicationContext } from "@ui/app/context.ts";
import type { ChatSelectionSource } from "@ui/lib/chat/chat-types.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

type SelectionAction = (selection: ChatSelectionSource, anchorRect: DOMRect) => void;

export type ChatSelectionPopupActions = {
  paneId: string;
  applicationContext?: ApplicationContext;
  onAddToChat?: SelectionAction;
  onAddToHomeAgent?: SelectionAction;
  onAskSideChat?: SelectionAction;
  onAskNewSession: (selection: ChatSelectionSource) => void;
};

export type ChatAnnotationEditorOptions = {
  paneId: string;
  anchorRect: DOMRect;
  anchorElement?: HTMLElement;
  selectionAnchor?: { selection: ChatSelectionSource; bubbles?: Iterable<HTMLElement> };
  comment: string;
  expanded?: boolean;
  sideChat?: boolean;
  readSignal?: AbortSignal;
  onSave: (comment: string) => boolean | void | Promise<boolean>;
  onDelete?: () => void;
  onCancel?: () => void;
};

/** Opens the editor and says whether it is the popup that is open now. */
type AnnotationEditor = (options: ChatAnnotationEditorOptions) => boolean | undefined;

let activePopup: {
  element: HTMLElement;
  listeners: AbortController;
  paneId: string;
  dispose: () => void;
} | null = null;
let popupTimer: { timer: number; paneId: string } | null = null;
let pendingEditor: { paneId: string; listeners: AbortController } | null = null;
let loadAnnotationEditor: (() => Promise<AnnotationEditor>) | undefined;

/**
 * Called once by the chat routes with the lazy import of the Angular editor for comments on a
 * selection. The editor mounts itself with `mountChatSelectionPopup`.
 */
export function registerChatAnnotationEditor(load: () => Promise<AnnotationEditor>): () => void {
  loadAnnotationEditor = load;
  return () => {
    if (loadAnnotationEditor === load) {
      loadAnnotationEditor = undefined;
    }
  };
}

const isEscape = (event: KeyboardEvent) =>
  matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.escape, event);

/** Undefined when the reader went on to something else before the editor was loaded. */
export async function showChatAnnotationEditor(
  options: ChatAnnotationEditorOptions,
  current: () => boolean,
): Promise<boolean | undefined> {
  if (options.readSignal?.aborted || !current()) {
    return undefined;
  }
  removeChatSelectionPopup();
  if (!loadAnnotationEditor) {
    throw new Error("The annotation editor is not registered.");
  }
  const pending = { paneId: options.paneId, listeners: new AbortController() };
  pendingEditor = pending;
  const { signal } = pending.listeners;
  if (options.readSignal) {
    listen(
      options.readSignal,
      "abort",
      () => {
        if (pendingEditor === pending) {
          removeChatSelectionPopup();
        }
      },
      { signal, once: true },
    );
  }
  listen(document, "pointerdown", () => removeChatSelectionPopup(), { capture: true, signal });
  listen(document, "scroll", () => removeChatSelectionPopup(), {
    capture: true,
    passive: true,
    signal,
  });
  listen(
    document,
    "keydown",
    (event) => {
      if (isEscape(event)) {
        event.preventDefault();
        event.stopPropagation();
        removeChatSelectionPopup();
        options.onCancel?.();
      }
    },
    { signal },
  );
  const isWanted = () => pendingEditor === pending && !options.readSignal?.aborted && current();
  const settle = () => {
    if (pendingEditor === pending) {
      pendingEditor = null;
    }
    pending.listeners.abort();
  };
  let showEditor: AnnotationEditor;
  try {
    showEditor = await loadAnnotationEditor();
  } catch (error) {
    const report = isWanted();
    settle();
    if (report) {
      throw error;
    }
    return undefined;
  }
  const wanted = isWanted();
  settle();
  return wanted ? showEditor(options) : undefined;
}

/** Closes the popup, and drops one that is about to open. Without a pane: of any pane. */
export function removeChatSelectionPopup(paneId?: string): void {
  if (paneId === undefined || pendingEditor?.paneId === paneId) {
    pendingEditor?.listeners.abort();
    pendingEditor = null;
  }
  if (popupTimer && (paneId === undefined || popupTimer.paneId === paneId)) {
    window.clearTimeout(popupTimer.timer);
    popupTimer = null;
  }
  if (paneId !== undefined && activePopup?.paneId !== paneId) {
    return;
  }
  const popup = activePopup;
  activePopup = null;
  popup?.listeners.abort();
  popup?.dispose();
}

export function isChatSelectionPopupFocused(paneId: string): boolean {
  return activePopup?.paneId === paneId && activePopup.element.contains(document.activeElement);
}

export function isChatSelectionPopupElement(element: HTMLElement): boolean {
  return activePopup?.element === element;
}

/** Makes `popup` the open popup. The signal aborts when it is closed. */
export function registerChatSelectionPopup(
  popup: HTMLElement,
  paneId: string,
  dispose: () => void,
): AbortSignal {
  const listeners = new AbortController();
  activePopup = { element: popup, listeners, paneId, dispose };
  return listeners.signal;
}

/**
 * Offers the actions for selected text of the transcript. Substitute, with the rest of this
 * file, for ui/src/pages/chat/components/chat-selection-popup.tsx.
 */
export function handleChatSelectionPointerUp(
  event: PointerEvent,
  actions: ChatSelectionPopupActions,
): void {
  const threadRoot = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  if (!threadRoot) {
    return;
  }
  removeChatSelectionPopup();
  const pending: NonNullable<typeof popupTimer> = {
    paneId: actions.paneId,
    // The browser updates the selection after the event.
    timer: window.setTimeout(() => {
      popupTimer = null;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) {
        return;
      }
      const range = selection.getRangeAt(0);
      const text = selection.toString();
      if (
        !threadRoot.isConnected ||
        !threadRoot.contains(range.commonAncestorContainer) ||
        !text.trim()
      ) {
        return;
      }
      removeChatSelectionPopup();
      popupTimer = pending;
      void import("./selection-toolbar")
        .then(({ showChatSelectionToolbar }) => {
          if (popupTimer !== pending) {
            return;
          }
          popupTimer = null;
          const current = window.getSelection();
          if (
            threadRoot.isConnected &&
            current?.rangeCount === 1 &&
            current.getRangeAt(0) === range &&
            current.toString() === text
          ) {
            showChatSelectionToolbar(threadRoot, current, actions);
          }
        })
        .catch((error: unknown) => {
          if (popupTimer === pending) {
            popupTimer = null;
          }
          reportError(error);
        });
    }, 0),
  };
  popupTimer = pending;
}
