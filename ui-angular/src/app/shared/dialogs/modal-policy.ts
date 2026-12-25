import { activeElement, isHtmlElement, tabbableElements } from "@ui/components/focus-navigation.ts";
import { createOverlay, findOverlayParent } from "@ui/components/overlay-lifecycle.ts";
import { containsComposed } from "@ui/components/overlay-registry.ts";
import { acquireNativeOverlayOcclusion } from "@ui/lib/native-overlay-occlusion.ts";
import { composedParent } from "@ui/lib/navigation-click.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { openModalLayer } from "../../core/dialogs/modal-layer";

export type ModalPolicyOptions = {
  host: HTMLElement;
  dialog: HTMLDialogElement;
  /** Gets focus on opening instead of the dialog itself. */
  initialFocus: () => HTMLElement | null;
  /** Gets focus on closing when nothing had focus on opening. */
  returnFocusFallback: () => HTMLElement | null;
  /** Keeps a native browser view visible behind the backdrop. */
  nativeBrowserBackdrop: () => boolean;
  openChanged: (open: boolean) => void;
};

export type ModalPolicy = {
  request(open: boolean): void;
  /** Moves focus from the dialog itself to its content, for content that arrived later. */
  focusContent(): void;
  /** Null leaves focus alone on closing, undefined goes back to the default. */
  setReturnFocusTarget(target: HTMLElement | null | undefined): void;
  connect(open: boolean): void;
  disconnect(): void;
  dispose(): void;
};

const scrollLocks = new WeakMap<Document, Set<HTMLElement>>();

function acquirePresentation(host: HTMLElement, nativeBrowserBackdrop: boolean): () => void {
  const doc = host.ownerDocument;
  const { classList } = doc.documentElement;
  const locks = scrollLocks.get(doc) ?? new Set<HTMLElement>();
  scrollLocks.set(doc, locks);
  locks.add(host);
  if (locks.size === 1) {
    const gutter = (doc.defaultView?.innerWidth ?? 0) - doc.documentElement.clientWidth;
    classList.toggle("oc-modal-scroll-gutter", gutter > 1);
  }
  classList.add("oc-modal-scroll-lock");
  const releaseOcclusion = acquireNativeOverlayOcclusion(nativeBrowserBackdrop);
  return () => {
    releaseOcclusion();
    locks.delete(host);
    if (locks.size === 0) {
      classList.remove("oc-modal-scroll-lock", "oc-modal-scroll-gutter");
    }
  };
}

function restoreFocus(target: HTMLElement): void {
  focusProgrammatically(target, { preventScroll: true });
  target.dispatchEvent(new Event("openclaw:restore-focus"));
}

function isFocusable(target: HTMLElement): boolean {
  if (target.matches(":disabled")) {
    return false;
  }
  for (let element: Element | null = target; element; element = composedParent(element)) {
    if (element.hasAttribute("inert")) {
      return false;
    }
  }
  return true;
}

/** The row of a menu that opened a dialog is gone when it closes. The button of the menu is not. */
function outsideMenu(element: HTMLElement): HTMLElement {
  const id = element.closest('[role="menu"]')?.id;
  const trigger = id && element.ownerDocument.querySelector<HTMLElement>(`[aria-controls="${id}"]`);
  return trigger ? outsideMenu(trigger) : element;
}

/** Asks `settled` again whenever the element may have become focusable, until it says yes. */
function watchFocusable(target: HTMLElement, settled: () => boolean): void {
  // Angular and Carbon enable a control only when they render, which is later than a microtask.
  const observer = new MutationObserver(() => {
    if (settled()) {
      observer.disconnect();
    }
  });
  for (let element: Element | null = target; element; element = composedParent(element)) {
    observer.observe(element, { attributes: true, attributeFilter: ["disabled", "inert"] });
  }
}

function isRadioInput(element: HTMLElement): element is HTMLInputElement {
  return element.localName === "input" && element.matches("[type=radio i]");
}

/** Tab reaches one radio of a group: the checked one, or else the first. */
function tabStops(dialog: HTMLElement): HTMLElement[] {
  const eligible = [...tabbableElements(dialog.children)];
  return eligible.filter((element) => {
    if (!isRadioInput(element) || !element.name) {
      return true;
    }
    const group = eligible.filter(
      (candidate): candidate is HTMLInputElement =>
        isRadioInput(candidate) &&
        candidate.name === element.name &&
        candidate.form === element.form &&
        candidate.getRootNode() === element.getRootNode(),
    );
    return element === (group.find((radio) => radio.checked) ?? group[0]);
  });
}

const CARBON_LAYERS = ["cds-dropdown", "cds-combo-box", "cds-multi-select", "cds-date-picker"];

/** Carbon's own layers are not in the overlay registry, so Escape would close them and the dialog. */
function closesCarbonLayer(event: KeyboardEvent): boolean {
  return event
    .composedPath()
    .some(
      (target) =>
        target instanceof Element &&
        CARBON_LAYERS.includes(target.localName) &&
        target.hasAttribute("open"),
    );
}

/** Carbon elements render later than Angular, and cannot take focus before. */
function rendered(element: HTMLElement): Promise<unknown> | undefined {
  const pending: unknown = Reflect.get(element, "updateComplete");
  return pending instanceof Promise ? pending : undefined;
}

/**
 * Port of createModalPolicy in ui/src/components/modal-dialog.tsx: stacking, dismissal, focus and
 * scroll lock of a native modal dialog.
 */
export function createModalPolicy(options: ModalPolicyOptions): ModalPolicy {
  const { host, dialog } = options;
  let disposed = false;
  let detaching = false;
  let programmatic = false;
  let dismissing = false;
  let returnFocus: HTMLElement | null = null;
  let returnFocusCaptured = false;
  let returnOverride: HTMLElement | null | undefined;
  let returnFocusPending = false;
  let openingInteraction = false;
  let initialFocusPending = false;
  let focusBeforeChrome: HTMLElement | null = null;
  let reportedOpen = false;
  let publication = 0;
  let focusReturnVersion = 0;
  let focusRequest = 0;
  let escapeClosesCarbonLayer = false;
  let releaseLayer: (() => void) | undefined;

  const isFocusGuard = (element: HTMLElement) =>
    element.parentElement === dialog && element.hasAttribute("data-modal-focus-edge");

  const focusWhenRendered = (target: HTMLElement) => {
    const request = ++focusRequest;
    focusProgrammatically(target, { preventScroll: true });
    const pending = rendered(target);
    if (!pending || containsComposed(target, activeElement(host))) {
      return;
    }
    if (activeElement(host) !== dialog) {
      focusProgrammatically(dialog, { preventScroll: true });
    }
    void pending.then(() => {
      if (request === focusRequest && dialog.open && activeElement(host) === dialog) {
        focusProgrammatically(target, { preventScroll: true });
      }
    });
  };

  const focusInitialContent = (initial = false) => {
    if (!host.isConnected || !dialog.open) {
      return;
    }
    const active = activeElement(host);
    const preferred = options.initialFocus();
    if (
      active &&
      active !== dialog &&
      !isFocusGuard(active) &&
      containsComposed(dialog, active) &&
      (!initial || (preferred && containsComposed(preferred, active)))
    ) {
      if (initial) {
        focusProgrammatically(active, { preventScroll: true });
      }
      return;
    }
    const target =
      focusBeforeChrome?.isConnected && containsComposed(dialog, focusBeforeChrome)
        ? focusBeforeChrome
        : (preferred ?? dialog);
    if (initial || target !== active) {
      focusWhenRendered(target);
    }
  };

  const clearReturnFocus = () => {
    returnFocus = null;
    returnFocusCaptured = false;
    returnOverride = undefined;
    returnFocusPending = false;
  };

  const restoreReturnFocus = () => {
    if (dialog.open || !returnFocusCaptured) {
      return;
    }
    const original = returnFocus;
    const target = returnOverride === undefined ? original : returnOverride;
    /** False when the person or the app has put the focus somewhere else. */
    const mayRestore = () => {
      const active = activeElement(host);
      return (
        !active ||
        active === host.ownerDocument.body ||
        active === host.ownerDocument.documentElement ||
        active === original ||
        containsComposed(dialog, active)
      );
    };
    if (returnOverride === null && activeElement(host) === original) {
      original?.blur();
    }
    if (!target?.isConnected || !mayRestore()) {
      clearReturnFocus();
      return;
    }
    if (isFocusable(target)) {
      clearReturnFocus();
      restoreFocus(target);
      return;
    }
    // The trigger may be inert or disabled until the action that closed the dialog settles.
    returnFocusPending = true;
    const version = ++focusReturnVersion;
    const connected = host.isConnected;
    /** False while the trigger cannot take focus yet. */
    const settled = (): boolean => {
      if (version !== focusReturnVersion || host.isConnected !== connected || dialog.open) {
        return true;
      }
      if (!target.isConnected || !mayRestore()) {
        clearReturnFocus();
        return true;
      }
      if (!isFocusable(target)) {
        return false;
      }
      clearReturnFocus();
      restoreFocus(target);
      return true;
    };
    queueMicrotask(() => {
      if (!settled()) {
        watchFocusable(target, settled);
      }
    });
  };

  const captureReturnFocus = () => {
    const active = activeElement(host);
    const fallback = options.returnFocusFallback();
    const nothingFocused = !active || active === host.ownerDocument.body;
    returnFocus = nothingFocused && fallback?.isConnected ? outsideMenu(fallback) : active;
    returnFocusCaptured = true;
  };

  const finishInitialFocus = () => {
    if (initialFocusPending) {
      focusInitialContent(!openingInteraction);
      initialFocusPending = false;
    }
  };

  const dispatch = (type: string, cancelable: boolean) =>
    host.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, cancelable }));

  const overlay = createOverlay("modal-dialog", undefined, {
    dispatchLifecycleEvent(type, cancelable = false) {
      if (type === "overlay-hide") {
        dismissing = true;
        try {
          const asked = !programmatic && !detaching && cancelable;
          const accepted = asked ? dispatch("modal-cancel", true) : true;
          return dispatch(type, cancelable) && accepted;
        } finally {
          dismissing = false;
        }
      }
      if (type === "overlay-after-show") {
        focusInitialContent();
      } else if (type === "overlay-after-hide") {
        restoreReturnFocus();
      }
      return dispatch(type, cancelable);
    },
    native: {
      isOpen: () => dialog.open,
      show: () => {
        focusReturnVersion += 1;
        if (!dialog.open) {
          if (returnFocusPending) {
            clearReturnFocus();
          }
          captureReturnFocus();
          if (returnFocus) {
            overlay.setReturnTarget(returnFocus);
          }
        }
        openingInteraction = false;
        initialFocusPending = true;
        focusBeforeChrome = null;
        dialog.showModal();
        if (overlay.open) {
          finishInitialFocus();
        }
      },
      hide: () => dialog.close(),
    },
    dismissOutsidePointer: false,
    dismissOutsideFocus: false,
    // The source leaves Escape to the browser, which closes a dialog that refused once already.
    dismissEscape: true,
    onEscape: () => {
      if (escapeClosesCarbonLayer) {
        escapeClosesCarbonLayer = false;
      } else {
        request(false, false);
      }
      return true;
    },
    onInitialFocus: finishInitialFocus,
    acquireOcclusion: () => acquirePresentation(host, options.nativeBrowserBackdrop()),
  });

  const publishOpen = (open: boolean, force = false) => {
    if (detaching || disposed || !host.isConnected || (!force && reportedOpen === open)) {
      return;
    }
    reportedOpen = open;
    publication += 1;
    options.openChanged(open);
  };

  /** `byApp` is false for a dismissal by the person, which "modal-cancel" may refuse. */
  function request(next: boolean, byApp = true): void {
    if (disposed || !host.isConnected || (!next && dismissing)) {
      return;
    }
    if (next) {
      overlay.setParent(findOverlayParent(host));
    }
    const previousProgrammatic = programmatic;
    programmatic = byApp;
    const beforePublication = publication;
    try {
      const accepted = overlay.request(next, next ? "first" : "none");
      if (beforePublication === publication) {
        publishOpen(overlay.open, !accepted && overlay.open !== next);
      }
    } finally {
      programmatic = previousProgrammatic;
    }
  }

  // Back on Android. Browsers also send it for Escape when a page script stops the keydown event.
  const cancel = (event: Event) => {
    if (event.target === dialog) {
      event.preventDefault();
      event.stopPropagation();
      request(false, false);
    }
  };
  const pointerdown = () => {
    if (initialFocusPending) {
      openingInteraction = true;
    }
  };
  const mousedown = (event: MouseEvent) => {
    if (event.target === dialog && event.button === 0 && event.detail === 1) {
      event.preventDefault();
      request(false, false);
    }
  };
  const keydown = (event: KeyboardEvent) => {
    if (initialFocusPending) {
      openingInteraction = true;
    }
    escapeClosesCarbonLayer = event.key === "Escape" && closesCarbonLayer(event);
    if (
      event.key === "Tab" &&
      !event.defaultPrevented &&
      event.target === dialog &&
      tabbableElements(dialog.children).next().done
    ) {
      event.preventDefault();
    }
  };
  const focusin = (event: FocusEvent) => {
    if (isHtmlElement(event.target) && isFocusGuard(event.target)) {
      const stops = tabStops(dialog);
      const backwards =
        event.target.dataset["modalFocusEdge"] === "start" &&
        (!initialFocusPending || openingInteraction);
      (stops.at(backwards ? -1 : 0) ?? dialog).focus({ preventScroll: true });
      return;
    }
    if (event.target === dialog) {
      if (initialFocusPending && !openingInteraction) {
        return;
      }
      focusBeforeChrome =
        isHtmlElement(event.relatedTarget) &&
        !isFocusGuard(event.relatedTarget) &&
        containsComposed(dialog, event.relatedTarget)
          ? event.relatedTarget
          : null;
      focusInitialContent();
    }
  };
  const stopListeners = [
    listen(dialog, "cancel", cancel),
    listen(dialog, "pointerdown", pointerdown, true),
    listen(dialog, "mousedown", { handleEvent: mousedown }, true),
    listen(dialog, "keydown", { handleEvent: keydown }, true),
    listen(dialog, "focusin", { handleEvent: focusin }),
  ];

  const closeLayer = () => {
    releaseLayer?.();
    releaseLayer = undefined;
  };
  overlay.bindSurface(dialog);
  overlay.setParent(findOverlayParent(host));
  overlay.subscribe((open) => {
    if (open && host.isConnected) {
      releaseLayer ??= openModalLayer(host);
    } else {
      closeLayer();
    }
    if (!open) {
      initialFocusPending = false;
      restoreReturnFocus();
    }
    publishOpen(open);
  });

  return {
    request: (open) => request(open),
    focusContent: () => focusInitialContent(),
    setReturnFocusTarget(target) {
      if (returnFocusPending) {
        focusReturnVersion += 1;
        clearReturnFocus();
      }
      returnOverride = target;
    },
    connect(open) {
      focusReturnVersion += 1;
      if (returnFocusPending) {
        clearReturnFocus();
      }
      request(open);
    },
    disconnect() {
      focusReturnVersion += 1;
      detaching = true;
      try {
        overlay.retire();
        closeLayer();
        restoreReturnFocus();
      } finally {
        detaching = false;
      }
    },
    dispose() {
      disposed = true;
      detaching = true;
      overlay.dispose();
      closeLayer();
      restoreReturnFocus();
      stopListeners.forEach((stop) => stop());
    },
  };
}
