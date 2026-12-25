import { escapeChatMarkdownText } from "@openclaw/normalization-core/markdown-escape";
import { sessionParticipationBlocked } from "@ui/app/operator-access.ts";
import { selectedRenderedMathParts } from "@ui/components/markdown-math-element.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { ChatSelectionSource } from "@ui/lib/chat/chat-types.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { readSessionMethodScopeAccess } from "@ui/lib/session-method-access.ts";
import { showToast } from "@ui/lib/toast.ts";
import { ownedChatPaneSessionKey } from "@ui/pages/chat/chat-page-navigation.ts";
import {
  registerChatSelectionPopup,
  removeChatSelectionPopup,
  type ChatSelectionPopupActions,
} from "./selection-popup";

registerChatMessageMetadataEnglish();

const VIEWPORT_MARGIN_PX = 8;

export type SelectionToolbarAction = {
  id: "add-to-chat" | "add-to-home" | "ask-side-chat" | "ask-new-session";
  label: string;
  /** A longer name for a screen reader. */
  ariaLabel?: string;
  run(): void;
};

export type SelectionToolbarRequest = {
  ariaLabel: string;
  actions: readonly SelectionToolbarAction[];
  /** Append the toolbar to it. The toolbar must not take the focus on pointer down. */
  container: HTMLElement;
};

type MountToolbar = (request: SelectionToolbarRequest) => {
  element: HTMLElement;
  dispose(): void;
};

let mountToolbar: MountToolbar | undefined;

/** Called once by the chat routes with the Angular toolbar for selected text. */
export function registerChatSelectionToolbar(mount: MountToolbar): () => void {
  mountToolbar = mount;
  return () => {
    if (mountToolbar === mount) {
      mountToolbar = undefined;
    }
  };
}

/** Quotes into the home agent that is docked beside a page, if this user may write there. */
function homeQuoteAction(actions: ChatSelectionPopupActions, source: HTMLElement) {
  const context = actions.applicationContext;
  const target = context?.assistantDock?.resolveHomePageSelection?.(source);
  if (!context || !target) {
    return undefined;
  }
  const { session, sourceKey, sessionKey, agentId } = target;
  const key = ownedChatPaneSessionKey(context, sessionKey, agentId);
  const homePane = () =>
    target.pane(key) ?? (key === sessionKey ? undefined : target.pane(sessionKey));
  const access = readSessionMethodScopeAccess(context.gateway.snapshot.hello?.auth, {
    method: "chat.send",
    sessionScope: true,
    session,
  });
  if (
    homePane() ||
    session?.archived ||
    session?.providerReview ||
    (session && sessionParticipationBlocked(session)) ||
    session?.sendDisabledReason ||
    (!access.allowed && (session || access.cause !== "session-not-owned"))
  ) {
    return undefined;
  }
  return (selection: ChatSelectionSource) => {
    const { client } = context.gateway.snapshot;
    target.open((ready) => {
      void ready
        .then(async () => {
          await context.routeOutlet?.settlePresentation();
          const pane = homePane();
          await pane?.updateComplete;
          await pane?.composerRestored;
          if (
            pane?.composerElement?.disabled !== false ||
            context.gateway.snapshot.client !== client ||
            homePane() !== pane ||
            !pane.stageSelectionComment?.({ ...selection, sessionKey: sourceKey, comment: "" })
          ) {
            throw new UserFacingError(t("chat.messages.homeQuoteFailed"));
          }
        })
        .catch((error: unknown) => showToast({ severity: "error", message: formatUiError(error) }));
    });
  };
}

/** Where the selection is in the text of its message, as comments and quotes store it. */
function selectionSource(bubble: HTMLElement, selection: Selection, range: Range) {
  const prefix = range.cloneRange();
  prefix.selectNodeContents(bubble);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  const formulas = selectedRenderedMathParts(selection);
  const { messageId, entryId } = bubble.dataset;
  return {
    text: formulas?.join("") ?? selection.toString(),
    ...(formulas && {
      // Every second part is a formula, which keeps its source.
      quoteText: formulas
        .map((part, index) => (index % 2 ? part : escapeChatMarkdownText(part)))
        .join(""),
    }),
    start,
    end: start + range.toString().length,
    ...(messageId ? { messageId } : {}),
    ...(entryId ? { entryId } : {}),
  } satisfies ChatSelectionSource;
}

/** Shows what can be done with the selected text of one message. */
export function showChatSelectionToolbar(
  threadRoot: HTMLElement,
  selection: Selection,
  actions: ChatSelectionPopupActions,
): void {
  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;
  const element = container instanceof Element ? container : container.parentElement;
  const bubble = element?.closest<HTMLElement>(".chat-bubble");
  if (!bubble || !threadRoot.contains(bubble)) {
    return;
  }
  if (!mountToolbar) {
    throw new Error("The selection toolbar is not registered.");
  }
  const currentRange = () => {
    if (selection.rangeCount !== 1 || !selection.toString().trim()) {
      return null;
    }
    const current = selection.getRangeAt(0);
    return bubble.contains(current.commonAncestorContainer) ? current : null;
  };
  const activate = (action: (source: ChatSelectionSource, anchor: DOMRect) => void) => () => {
    const current = currentRange();
    const source = current && selectionSource(bubble, selection, current);
    removeChatSelectionPopup();
    if (source) {
      const anchor = current.getBoundingClientRect();
      selection.removeAllRanges();
      action(source, anchor);
    }
  };
  const { onAddToChat, onAskSideChat } = actions;
  const addToHome = actions.onAddToHomeAgent ?? homeQuoteAction(actions, threadRoot);
  const anchor = range.getBoundingClientRect();
  const toolbar = mountToolbar({
    ariaLabel: t("chat.messages.selectionActions"),
    container: document.body,
    actions: [
      ...(onAddToChat
        ? [
            {
              id: "add-to-chat" as const,
              label: t("chat.messages.addToChat"),
              run: activate(onAddToChat),
            },
          ]
        : []),
      ...(addToHome
        ? [
            {
              id: "add-to-home" as const,
              label: t("chat.messages.addToHomeAgent"),
              run: activate(addToHome),
            },
          ]
        : []),
      ...(onAskSideChat
        ? [
            {
              id: "ask-side-chat" as const,
              label: t("chat.messages.askInSideChat"),
              run: activate(onAskSideChat),
            },
          ]
        : []),
      {
        id: "ask-new-session",
        label: t("chat.messages.newSessionOption"),
        ariaLabel: t("chat.messages.askInNewSession"),
        run: activate((source) => actions.onAskNewSession(source)),
      },
    ],
  });
  const signal = mountChatSelectionPopup(toolbar.element, {
    paneId: actions.paneId,
    layout: () => positionChatSelectionPopup(toolbar.element, anchor),
    dispose: () => toolbar.dispose(),
  });
  listen(
    document,
    "selectionchange",
    () => {
      if (!currentRange()) {
        removeChatSelectionPopup();
      }
    },
    { signal },
  );
}

/** Places a popup above the anchor, or below it where there is no room or `growDown` fits. */
export function positionChatSelectionPopup(
  popup: HTMLElement,
  anchor: DOMRect,
  options: { growDown?: boolean } = {},
): void {
  const viewport = window.visualViewport;
  const minLeft = (viewport?.offsetLeft ?? 0) + VIEWPORT_MARGIN_PX;
  const minTop = (viewport?.offsetTop ?? 0) + VIEWPORT_MARGIN_PX;
  const right = minLeft + (viewport?.width ?? window.innerWidth) - VIEWPORT_MARGIN_PX * 2;
  const bottom = minTop + (viewport?.height ?? window.innerHeight) - VIEWPORT_MARGIN_PX * 2;
  popup.style.maxWidth = `${right - minLeft}px`;
  popup.style.maxHeight = `${bottom - minTop}px`;
  const { width, height } = popup.getBoundingClientRect();
  const left = anchor.left + anchor.width / 2 - width / 2;
  const above = anchor.top - height - VIEWPORT_MARGIN_PX;
  const below = anchor.bottom + VIEWPORT_MARGIN_PX;
  const top = (options.growDown && below + height <= bottom) || above < minTop ? below : above;
  popup.style.left = `${Math.max(minLeft, Math.min(left, right - width))}px`;
  popup.style.top = `${Math.max(minTop, Math.min(top, bottom - height))}px`;
}

/** Makes `popup` the open popup and closes it on Escape, on a press outside and on a scroll. */
export function mountChatSelectionPopup(
  popup: HTMLElement,
  options: {
    paneId: string;
    layout: () => void;
    dispose: () => void;
    onEscape?: () => void;
    /** False keeps the popup while the page scrolls, such as for a changed comment. */
    dismissOnScroll?: () => boolean;
  },
): AbortSignal {
  const signal = registerChatSelectionPopup(popup, options.paneId, options.dispose);
  const { layout } = options;
  layout();
  const outside = (event: Event) =>
    !(event.target instanceof Node) || !popup.contains(event.target);
  listen(
    document,
    "pointerdown",
    (event) => {
      if (outside(event)) {
        removeChatSelectionPopup();
      }
    },
    { capture: true, signal },
  );
  listen(
    document,
    "keydown",
    (event) => {
      if (matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.escape, event)) {
        event.preventDefault();
        event.stopPropagation();
        removeChatSelectionPopup();
        options.onEscape?.();
      }
    },
    { signal },
  );
  listen(
    document,
    "scroll",
    (event) => {
      if (outside(event) && (options.dismissOnScroll?.() ?? true)) {
        removeChatSelectionPopup();
      }
    },
    { capture: true, passive: true, signal },
  );
  listen(window, "resize", layout, { signal });
  if (window.visualViewport) {
    listen(window.visualViewport, "resize", layout, { signal });
  }
  return signal;
}
