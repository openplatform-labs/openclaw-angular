/**
 * Adds the parts of the popover API and of layout that jsdom lacks and overlays need. Sizes,
 * positions, focus rings and animations need a browser to check. Call it once at the top of a spec.
 */
export function prepareJsdomForPopovers(): void {
  const open = new WeakSet<Element>();
  const prototype = HTMLElement.prototype;
  const matches = Element.prototype.matches;
  const toggle = (element: HTMLElement, next: boolean) => {
    if (open.has(element) === next) {
      return;
    }
    const states = { oldState: next ? "closed" : "open", newState: next ? "open" : "closed" };
    const event = (type: string) => Object.assign(new Event(type), states);
    element.dispatchEvent(event("beforetoggle"));
    // Its own style sheet hides every popover, and what is hidden gets no focus.
    if (next) {
      open.add(element);
      element.style.display = "block";
    } else {
      open.delete(element);
      element.style.removeProperty("display");
    }
    if (next) {
      element.querySelector<HTMLElement>("[autofocus]")?.focus();
    }
    queueMicrotask(() => element.dispatchEvent(event("toggle")));
  };
  prototype.showPopover = function (this: HTMLElement) {
    toggle(this, true);
  };
  prototype.hidePopover = function (this: HTMLElement) {
    toggle(this, false);
  };
  Object.defineProperty(Element.prototype, "matches", {
    configurable: true,
    writable: true,
    value(this: Element, selector: string) {
      return selector === ":popover-open"
        ? open.has(this) && this.isConnected
        : matches.call(this, selector.replaceAll(":focus-visible", ":focus"));
    },
  });
  Element.prototype.getAnimations ??= () => [];
  Element.prototype.checkVisibility ??= function (this: Element) {
    for (let node: Element | null = this; node; node = node.parentElement) {
      if (
        node.hasAttribute("hidden") ||
        (node.hasAttribute("popover") && !open.has(node)) ||
        getComputedStyle(node).visibility === "hidden"
      ) {
        return false;
      }
    }
    return true;
  };
  Element.prototype.scrollIntoView ??= () => undefined;
  globalThis.matchMedia ??= (media: string) =>
    Object.assign(new EventTarget(), {
      media,
      matches: false,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    }) as MediaQueryList;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  if (!("PointerEvent" in globalThis)) {
    class JsdomPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "";
      }
    }
    Object.assign(globalThis, { PointerEvent: JsdomPointerEvent });
  }
}

/** The registry finishes an opening or a closing after a frame. */
export async function overlaySettled(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve));
}
