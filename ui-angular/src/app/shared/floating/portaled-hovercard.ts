/**
 * Substitute for ui/src/components/portaled-hovercard.ts, for neutral owners of ui/src that show a
 * card and for the directive `[appHovercard]`. The original needs Solid to learn what can get focus
 * in a card; this one reads the document.
 */
import { promoteToPopoverTopLayer } from "@ui/components/menu-surface.ts";
import { retainShadowStyles } from "@ui/components/solid/shadow-styles.ts";
import { resolveTransientContainer } from "@ui/components/transient-container.ts";
import { composedAncestors, composedParent } from "@ui/lib/navigation-click.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { isOnTheWay, type Point, type Side } from "./pointer-aim";
import styles from "./styles/hovercard.css" with { loader: "text" };

const GAP = 10;
const VIEWPORT_PADDING = 12;
const AIM_REST_MS = 150;
const POINTER_EXIT_MS = 220;
const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

type Placement = "horizontal" | "vertical";
type Timer = ReturnType<typeof setTimeout>;
type Aim = {
  apex: Point;
  path: EventTarget[];
  pending: { target: Element; run: () => void } | null;
  rest: Timer | undefined;
};

export function createPortaledHovercardOwner(
  close: () => void,
  closeDelayMs = 120,
  dismiss: () => void = close,
) {
  let closeTimer: Timer | undefined;
  let openTimer: Timer | undefined;
  let finishExit: (() => void) | undefined;
  let stopPositioning: (() => void) | undefined;
  let positionCard: (() => void) | undefined;
  let unmountContents: (() => void) | undefined;
  let releaseStyles: (() => void) | undefined;
  let trigger: HTMLElement | null = null;
  let anchor: HTMLElement | null = null;
  let presentation: MutationObserver | undefined;
  let presentedIn: Node[] = [];
  let lastPoint: Point | undefined;
  let aim: Aim | undefined;

  const stopAim = () => {
    clearTimeout(aim?.rest);
    aim = undefined;
  };
  const finishAim = () => {
    const finished = aim;
    stopAim();
    if (finished?.pending && finished.path.includes(finished.pending.target)) {
      finished.pending.run();
    } else {
      portal.scheduleClose();
    }
  };
  const aimsAtCard = ({ apex }: Pick<Aim, "apex">, event: PointerEvent) => {
    const { card } = portal;
    return (
      card !== null &&
      isOnTheWay(apex, card.getBoundingClientRect(), (card.dataset["side"] ?? "right") as Side, {
        x: event.clientX,
        y: event.clientY,
      })
    );
  };
  const restartRest = (current: Aim) => {
    clearTimeout(current.rest);
    current.rest = current.pending ? setTimeout(finishAim, AIM_REST_MS) : undefined;
  };
  const followPointer = (event: PointerEvent) => {
    if (aim && portal.pointerInside) {
      stopAim();
    } else if (aim) {
      aim.path = event.composedPath();
      if (aim.pending && !aim.path.includes(aim.pending.target)) {
        aim.pending = null;
      }
      if (aimsAtCard(aim, event)) {
        restartRest(aim);
      } else {
        finishAim();
      }
    }
    lastPoint = { x: event.clientX, y: event.clientY };
  };

  /** A card must not outlive its trigger, nor stay over a page that a dialog has blocked. */
  const isPresented = () => {
    const gone =
      trigger &&
      (!trigger.isConnected ||
        composedAncestors(trigger).some(
          (node) =>
            node instanceof Element && node.matches('[inert], [hidden], [aria-hidden="true"]'),
        ));
    if (gone) {
      dismiss();
    }
    return !gone;
  };
  const observePresentation = () => {
    const ancestors = composedAncestors(trigger);
    if (
      ancestors.length === presentedIn.length &&
      ancestors.every((node, index) => node === presentedIn[index])
    ) {
      return;
    }
    presentation ??= new MutationObserver(() => {
      if (isPresented()) {
        observePresentation();
      }
    });
    presentation.disconnect();
    presentedIn = ancestors;
    for (const node of ancestors) {
      presentation.observe(node, {
        childList: true,
        attributes: true,
        attributeFilter: ["inert", "hidden", "aria-hidden", "slot", "name"],
      });
    }
  };

  const portal = {
    // SAFETY: mount and clearCard fill and empty this.
    card: null as HTMLDivElement | null,
    pointerInside: false,
    pointerOverCard: false,
    focusInside: false,
    cardFocusInside: false,
    /** Opened by a click; it stays until it is closed on purpose. */
    explicitHold: false,
    restoringFocus: false,

    get held(): boolean {
      return (
        portal.explicitHold ||
        portal.pointerInside ||
        portal.pointerOverCard ||
        portal.focusInside ||
        portal.cardFocusInside
      );
    },

    handleCardPointerLeave: () => {
      portal.pointerOverCard = false;
      portal.scheduleClose();
    },

    handleEscape: (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const target = trigger;
      const restore = portal.card?.contains(document.activeElement);
      close();
      if (restore) {
        portal.returnFocus(target);
      }
    },

    handleTriggerKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dismiss();
        return;
      }
      if (event.key !== "Tab" || event.shiftKey || event.composedPath()[0] !== trigger) {
        return;
      }
      const [first] = portal.focusables();
      if (first) {
        event.preventDefault();
        first.focus();
      }
    },

    /** The card is at the end of the document, so Tab past its edges returns to the trigger. */
    handleCardKeyDown: (event: KeyboardEvent) => {
      const tab = event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey;
      if (event.defaultPrevented || event.isComposing || (!tab && event.key !== "Escape")) {
        return;
      }
      if (tab && document.activeElement !== portal.focusables().at(event.shiftKey ? 0 : -1)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const target = trigger;
      dismiss();
      portal.returnFocus(target);
    },

    /** Runs an update that may remove the focused element, and puts the focus somewhere sensible. */
    renderContents(card: HTMLDivElement, update: () => void): void {
      const focused = card.contains(document.activeElement) ? document.activeElement : null;
      update();
      if (!focused) {
        return;
      }
      // Angular renders what a signal changed in a task that is queued by now.
      setTimeout(() => {
        if (portal.card !== card || document.activeElement !== document.body) {
          return;
        }
        const replacement =
          focused instanceof HTMLAnchorElement
            ? portal
                .focusables()
                .find((link) => link instanceof HTMLAnchorElement && link.href === focused.href)
            : undefined;
        if (replacement) {
          replacement.focus({ preventScroll: true });
        } else {
          portal.returnFocus(trigger);
          portal.focusInside = document.activeElement === trigger;
        }
      });
    },

    returnFocus(target: HTMLElement | null): void {
      portal.restoringFocus = true;
      target?.focus({ preventScroll: true });
      portal.restoringFocus = false;
    },

    schedulePointerExit(event?: PointerEvent): void {
      portal.pointerInside = false;
      stopAim();
      const from = anchor?.getBoundingClientRect();
      if (event && event.pointerType !== "touch" && event.relatedTarget && from) {
        const { x, y } = lastPoint ?? { x: event.clientX, y: event.clientY };
        const next: Aim = {
          apex: {
            x: Math.min(Math.max(x, from.left), from.right),
            y: Math.min(Math.max(y, from.top), from.bottom),
          },
          path: event.composedPath(),
          pending: null,
          rest: undefined,
        };
        if (aimsAtCard(next, event)) {
          aim = next;
          portal.clearClose();
          return;
        }
      }
      portal.scheduleClose(POINTER_EXIT_MS);
    },

    /** True when the pointer only crosses `target` on its way to the card. */
    deferPointerSwitch(event: PointerEvent, target: Element, run: () => void): boolean {
      if (!aim || !aimsAtCard(aim, event)) {
        return false;
      }
      aim.path = event.composedPath();
      aim.pending = { target, run };
      restartRest(aim);
      return true;
    },

    focusables(): HTMLElement[] {
      return [...(portal.card?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
        (element) => element.tabIndex >= 0 && !element.closest("[inert], [hidden]"),
      );
    },

    scheduleOpen(delay: number, open: () => void, target = trigger): void {
      clearTimeout(openTimer);
      trigger = target;
      observePresentation();
      openTimer = setTimeout(() => {
        openTimer = undefined;
        if (isPresented()) {
          open();
        }
      }, delay);
    },

    clearClose(): void {
      clearTimeout(closeTimer);
      closeTimer = undefined;
    },

    scheduleClose(delayMs = closeDelayMs): void {
      portal.clearClose();
      if (portal.held) {
        return;
      }
      if (!portal.card) {
        close();
        return;
      }
      closeTimer = setTimeout(() => {
        closeTimer = undefined;
        if (!portal.held) {
          close();
        }
      }, delayMs);
    },

    markTrigger(target: HTMLElement): void {
      if (trigger !== target) {
        unmarkTrigger(trigger);
      }
      trigger = target;
      target.setAttribute("aria-haspopup", "dialog");
      target.setAttribute("aria-expanded", "false");
      observePresentation();
    },

    mount(
      beside: HTMLElement,
      card: HTMLDivElement,
      placement: Placement,
      observeVisualViewport = true,
      unmount?: () => void,
    ): void {
      if (!isPresented()) {
        unmount?.();
        card.remove();
        return;
      }
      portal.clearCard();
      portal.card = card;
      anchor = beside;
      unmountContents = unmount;
      const ancestors: Element[] = [];
      for (let node: Element | null = beside; node; node = composedParent(node)) {
        ancestors.push(node);
      }
      const container = resolveTransientContainer(ancestors, beside.ownerDocument);
      if (!container) {
        portal.reset();
        return;
      }
      const position = () => positionCardBeside(beside, card, placement);
      let frame: number | undefined;
      const schedule = () => {
        frame ??= requestAnimationFrame(() => {
          frame = undefined;
          position();
        });
      };
      const viewport = observeVisualViewport ? window.visualViewport : null;
      const inCard = (event: Event) => event.composedPath().includes(card);
      const stops = [
        listen(card, "keydown", (event) => portal.handleCardKeyDown(event)),
        listen(card, "pointerenter", () => {
          portal.pointerOverCard = true;
          portal.clearClose();
          stopAim();
        }),
        listen(card, "focusin", () => {
          portal.cardFocusInside = true;
          portal.clearClose();
        }),
        listen(card, "focusout", (event) => {
          if (!(event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) {
            portal.cardFocusInside = false;
            portal.scheduleClose();
          }
        }),
        listen(window, "resize", schedule),
        listen(
          window,
          "scroll",
          (event: Event) => {
            const [source] = event.composedPath();
            if (
              !inCard(event) &&
              (source === window ||
                source === document ||
                ancestors.some((ancestor) => ancestor === source))
            ) {
              schedule();
            }
          },
          true,
        ),
        listen(document, "pointermove", followPointer, { capture: true, passive: true }),
        viewport && listen(viewport, "resize", schedule),
        viewport && listen(viewport, "scroll", schedule),
      ];
      releaseStyles = retainShadowStyles(document, [styles]);
      container.append(card);
      promoteToPopoverTopLayer(card, () => [card]);
      const expanded = trigger ?? beside;
      expanded.setAttribute("aria-controls", card.id);
      expanded.setAttribute("aria-expanded", "true");
      position();
      positionCard = position;
      stopPositioning = () => {
        cancelAnimationFrame(frame ?? 0);
        stops.forEach((stop) => stop?.());
      };
    },

    clearCard(exitDurationMs = 0): void {
      const { card } = portal;
      const unmount = unmountContents;
      const release = releaseStyles;
      stopPositioning?.();
      stopPositioning = undefined;
      positionCard = undefined;
      unmountContents = undefined;
      releaseStyles = undefined;
      anchor = null;
      lastPoint = undefined;
      stopAim();
      finishExit?.();
      portal.card = null;
      if (!card) {
        return;
      }
      const finish = () => {
        clearTimeout(timer);
        stopTransition?.();
        unmount?.();
        card.remove();
        release?.();
        if (finishExit === finish) {
          finishExit = undefined;
        }
      };
      let timer: Timer | undefined;
      let stopTransition: (() => void) | undefined;
      if (
        exitDurationMs <= 0 ||
        !card.isConnected ||
        globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        finish();
        return;
      }
      card.dataset["open"] = "false";
      card.style.pointerEvents = "none";
      stopTransition = listen(card, "transitionend", (event) => {
        if (event.target === card && event.propertyName === "opacity") {
          finish();
        }
      });
      timer = setTimeout(finish, exitDurationMs + 50);
      finishExit = finish;
    },

    position(): void {
      positionCard?.();
    },

    reset(exitDurationMs = 0): void {
      presentation?.disconnect();
      presentedIn = [];
      clearTimeout(openTimer);
      openTimer = undefined;
      portal.clearClose();
      portal.pointerInside = false;
      portal.pointerOverCard = false;
      portal.focusInside = false;
      portal.cardFocusInside = false;
      portal.explicitHold = false;
      unmarkTrigger(trigger);
      portal.clearCard(exitDurationMs);
      trigger = null;
    },
  };
  return portal;
}

function unmarkTrigger(trigger: HTMLElement | null): void {
  trigger?.removeAttribute("aria-controls");
  trigger?.removeAttribute("aria-expanded");
  trigger?.removeAttribute("aria-haspopup");
}

export function createPortaledHovercard(id: string, className: string): HTMLDivElement {
  const card = document.createElement("div");
  card.id = id;
  card.className = `portaled-hovercard ${className}`.trim();
  card.dataset["open"] = "true";
  card.setAttribute("role", "dialog");
  return card;
}

function positionCardBeside(anchor: HTMLElement, card: HTMLElement, placement: Placement): void {
  const { left, top, right, bottom } = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = card;
  const fitsBelow = bottom + GAP + height + VIEWPORT_PADDING <= innerHeight;
  const place = (side: Side, x: number, y: number) => {
    const within = (value: number, size: number, available: number) =>
      Math.max(VIEWPORT_PADDING, Math.min(value, available - size - VIEWPORT_PADDING));
    card.dataset["side"] = side;
    card.style.left = `${within(x, width, innerWidth)}px`;
    card.style.top = `${within(y, height, innerHeight)}px`;
  };
  if (placement === "horizontal") {
    const fitsRight = right + GAP + width + VIEWPORT_PADDING <= innerWidth;
    const fitsLeft = left - GAP - width >= VIEWPORT_PADDING;
    const fitsAbove = top - GAP - height >= VIEWPORT_PADDING;
    if (fitsRight || fitsLeft || (!fitsBelow && !fitsAbove)) {
      place(fitsRight ? "right" : "left", fitsRight ? right + GAP : left - width - GAP, top);
      return;
    }
  }
  if (fitsBelow) {
    place("bottom", left, bottom + GAP);
  } else {
    place("top", left, top - height - GAP);
  }
}
