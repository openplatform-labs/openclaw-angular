import { registerModalSurface } from "@ui/components/overlay-registry.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { getSafeLocalStorage } from "@ui/local-storage.ts";

const SKIP_REWIND_CONFIRM_PREFERENCE = "openclaw:skip-rewind-confirm";
const VIEWPORT_MARGIN_PX = 8;
const TRIGGER_GAP_PX = 6;

/** Text keys: chat.messages.rewind, rewindConfirm, dontAskAgain and common.cancel. */
export type RewindConfirmationRequest = {
  /** Append the popover to it. */
  container: HTMLElement;
  /** `remember` is the reader's "do not ask again". */
  confirm(remember: boolean): void;
  cancel(): void;
};

export type RewindConfirmationView = {
  /** The popover, already in the document. It keeps the focus inside while it is open. */
  element: HTMLElement;
  /** Gets the focus when the popover opens. */
  cancelButton: HTMLElement;
  dispose(): void;
};

type OpenView = (request: RewindConfirmationRequest) => RewindConfirmationView;
type DismissOptions = { restoreFocus?: boolean };

let openView: OpenView | undefined;
const confirmations = new Map<
  Element,
  { popover: HTMLElement; dismiss: (options?: DismissOptions) => void }
>();

/** Called once by the chat routes with the Angular popover. */
export function registerRewindConfirmationView(open: OpenView): () => void {
  openView = open;
  return () => {
    if (openView === open) {
      openView = undefined;
    }
  };
}

function shouldSkipConfirmation(): boolean {
  try {
    return getSafeLocalStorage()?.getItem(SKIP_REWIND_CONFIRM_PREFERENCE) === "1";
  } catch {
    return false;
  }
}

function rememberChoice(): void {
  try {
    getSafeLocalStorage()?.setItem(SKIP_REWIND_CONFIRM_PREFERENCE, "1");
  } catch {
    // The rewind goes on; the reader is asked again next time.
  }
}

export function dismissConfirmedActionPopovers(owner: ParentNode): void {
  for (const [popoverOwner, { dismiss }] of [...confirmations]) {
    if (owner.contains(popoverOwner)) {
      dismiss();
    }
  }
}

export function isConfirmedActionPopoverFocused(owner: Node): boolean {
  return [...confirmations].some(
    ([popoverOwner, { popover }]) =>
      owner.contains(popoverOwner) && popover.contains(document.activeElement),
  );
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/**
 * Above its trigger the popover hangs on its lower edge: its content may still grow, and must not
 * get under the pointer then. The size is the one without the scale of the opening animation.
 */
function placePopover(trigger: HTMLElement, popover: HTMLElement): void {
  const visual = window.visualViewport;
  const viewLeft = visual?.offsetLeft ?? 0;
  const viewTop = visual?.offsetTop ?? 0;
  const viewWidth = visual?.width ?? window.innerWidth;
  const viewHeight = visual?.height ?? window.innerHeight;
  const target = trigger.getBoundingClientRect();
  const width = Math.min(popover.offsetWidth, viewWidth - VIEWPORT_MARGIN_PX * 2);
  const height = Math.min(popover.offsetHeight, viewHeight - VIEWPORT_MARGIN_PX * 2);
  const above = target.top - viewTop - VIEWPORT_MARGIN_PX - TRIGGER_GAP_PX;
  const below = viewTop + viewHeight - target.bottom - VIEWPORT_MARGIN_PX - TRIGGER_GAP_PX;
  const placeBelow = above < height && below >= above;
  const left = clamp(
    target.right - width,
    viewLeft + VIEWPORT_MARGIN_PX,
    viewLeft + viewWidth - VIEWPORT_MARGIN_PX - width,
  );
  const top = clamp(
    placeBelow ? target.bottom + TRIGGER_GAP_PX : target.top - TRIGGER_GAP_PX - height,
    viewTop + VIEWPORT_MARGIN_PX,
    viewTop + viewHeight - VIEWPORT_MARGIN_PX - height,
  );
  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = placeBelow ? `${Math.round(top)}px` : "auto";
  popover.style.bottom = placeBelow
    ? "auto"
    : `${Math.round(document.documentElement.clientHeight - top - height)}px`;
  popover.dataset["placement"] = placeBelow ? "below" : "above";
}

/**
 * Substitute for ui/src/pages/chat/components/chat-message-confirmation-view.tsx: asks before the
 * conversation is rewound, unless the reader turned the question off. The trigger must be inside
 * an element with the class `chat-confirm-wrap`, which owns the popover.
 */
export function openChatRewindConfirmation(trigger: HTMLElement, action: () => void): void {
  if (shouldSkipConfirmation()) {
    action();
    return;
  }
  const owner = trigger.closest<HTMLElement>(".chat-confirm-wrap");
  if (!owner) {
    return;
  }
  const existing = confirmations.get(owner);
  if (existing) {
    existing.dismiss({ restoreFocus: true });
    return;
  }
  if (!openView) {
    throw new Error("The rewind confirmation view is not registered.");
  }
  const { body } = owner.ownerDocument;
  const listeners = new AbortController();
  const { signal } = listeners;
  let releaseModalSurface: (() => void) | undefined;
  const dismiss = (options?: DismissOptions) => {
    if (signal.aborted) {
      return;
    }
    listeners.abort();
    releaseModalSurface?.();
    ownerObserver.disconnect();
    confirmations.delete(owner);
    view.dispose();
    if (options?.restoreFocus && trigger.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  };
  const view = openView({
    container: body,
    cancel: () => dismiss({ restoreFocus: true }),
    confirm: (remember) => {
      if (signal.aborted) {
        return;
      }
      if (remember) {
        rememberChoice();
      }
      dismiss();
      action();
    },
  });
  const { element: popover } = view;
  const ownerObserver = new MutationObserver(() => {
    if (!owner.isConnected || !trigger.isConnected) {
      dismiss();
    }
  });
  ownerObserver.observe(body, { childList: true, subtree: true });
  releaseModalSurface = registerModalSurface(popover);
  confirmations.set(owner, { popover, dismiss });
  placePopover(trigger, popover);

  const closeOutside = (event: MouseEvent) => {
    const { target } = event;
    if (
      target instanceof Node &&
      !popover.contains(target) &&
      (event.type === "contextmenu" || !trigger.contains(target))
    ) {
      dismiss();
    }
  };
  listen(document, "contextmenu", closeOutside, { capture: true, signal });
  listen(
    window,
    "keydown",
    (event) => {
      if (event.key === "Escape" && popover.contains(document.activeElement)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        dismiss({ restoreFocus: true });
      }
    },
    { capture: true, signal },
  );
  view.cancelButton.focus({ preventScroll: true });
  requestAnimationFrame(() => {
    if (!signal.aborted && popover.isConnected) {
      placePopover(trigger, popover);
      listen(document, "click", closeOutside, { capture: true, signal });
    }
  });
}
