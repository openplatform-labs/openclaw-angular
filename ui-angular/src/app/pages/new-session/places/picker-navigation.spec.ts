import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createHostedReasonScroll, createPickerNavigation } from "./picker-navigation";

function key(name: string, init: KeyboardEventInit = {}) {
  return new KeyboardEvent("keydown", { key: name, cancelable: true, ...init });
}

function setup() {
  const root = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => root.remove());
  const navigation = createPickerNavigation();
  const input = root.appendChild(document.createElement("input"));
  const leaveInput = navigation.attachInput(input);
  const scrolled: string[] = [];
  const add = (value: string, before?: HTMLElement) => {
    const option = document.createElement("button");
    option.dataset["value"] = value;
    // jsdom has no layout.
    option.checkVisibility = () => !option.hidden;
    option.scrollIntoView = () => scrolled.push(value);
    root.insertBefore(option, before ?? null);
    return { option, remove: navigation.attachOption(option) };
  };
  const highlighted = () =>
    root.querySelector<HTMLElement>("[data-highlighted]")?.dataset["value"] ?? null;
  return { navigation, input, leaveInput, scrolled, add, highlighted };
}

describe("picker navigation", () => {
  it("moves through the options in the order of the page and stops at both ends", () => {
    const { navigation, input, scrolled, add, highlighted } = setup();
    const last = add("last");
    add("first", last.option);
    const down = key("ArrowDown");
    expect(navigation.keydown(down)).toBe(true);
    expect(down.defaultPrevented).toBe(true);
    expect(highlighted()).toBe("first");
    expect(input.getAttribute("aria-activedescendant")).toMatch(/-option-first$/u);
    expect(input.getAttribute("aria-owns")).toBe(input.getAttribute("aria-activedescendant"));
    navigation.keydown(key("ArrowDown"));
    navigation.keydown(key("ArrowDown"));
    expect(highlighted()).toBe("last");
    navigation.keydown(key("ArrowUp"));
    navigation.keydown(key("ArrowUp"));
    expect(highlighted()).toBe("first");
    expect(scrolled).toEqual(["first", "last", "last", "first", "first"]);
    navigation.clear();
    expect(highlighted()).toBeNull();
    expect(input.hasAttribute("aria-activedescendant")).toBe(false);
    navigation.keydown(key("ArrowUp"));
    expect(highlighted()).toBe("last");
  });

  it("chooses the highlighted option with Enter, and leaves Enter alone without one", () => {
    const { navigation, add } = setup();
    const { option } = add("one");
    const click = vi.fn();
    option.addEventListener("click", click);
    const nothing = key("Enter");
    expect(navigation.keydown(nothing)).toBe(false);
    expect(nothing.defaultPrevented).toBe(false);
    navigation.keydown(key("ArrowDown"));
    expect(navigation.keydown(key("Enter", { isComposing: true }))).toBe(false);
    expect(click).not.toHaveBeenCalled();
    expect(navigation.keydown(key("Enter"))).toBe(true);
    expect(click).toHaveBeenCalledOnce();
    expect(navigation.keydown(key("a"))).toBe(false);
  });

  it("skips options that are hidden or cannot be chosen", () => {
    const { navigation, add, highlighted } = setup();
    add("hidden").option.hidden = true;
    add("disabled").option.disabled = true;
    const blocked = add("blocked").option;
    blocked.setAttribute("aria-disabled", "true");
    add("open");
    navigation.keydown(key("ArrowDown"));
    expect(highlighted()).toBe("open");
    blocked.dispatchEvent(new Event("pointermove"));
    expect(highlighted()).toBe("open");
  });

  it("follows the pointer, and forgets an option or a field that left", () => {
    const { navigation, input, leaveInput, add, highlighted } = setup();
    const one = add("one");
    const two = add("two");
    two.option.dispatchEvent(new Event("pointermove"));
    expect(highlighted()).toBe("two");
    two.remove();
    expect(highlighted()).toBeNull();
    two.option.dispatchEvent(new Event("pointermove"));
    expect(highlighted()).toBeNull();
    one.option.dispatchEvent(new Event("pointermove"));
    leaveInput();
    expect(highlighted()).toBeNull();
    expect(input.hasAttribute("aria-activedescendant")).toBe(false);
    navigation.keydown(key("ArrowDown"));
    expect(input.hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("gives options of different pickers different ids", () => {
    const first = setup();
    const second = setup();
    for (const { navigation, add } of [first, second]) {
      add("same");
      navigation.keydown(key("ArrowDown"));
    }
    expect(first.input.getAttribute("aria-owns")).not.toBe(second.input.getAttribute("aria-owns"));
  });
});

describe("explanation of a hosted workspace", () => {
  function explanation(scrollHeight: number) {
    const element = document.createElement("div");
    Object.defineProperties(element, {
      clientHeight: { value: 100 },
      scrollHeight: { value: scrollHeight },
    });
    const scroll = createHostedReasonScroll();
    return { element, scroll, leave: scroll.attachReason(element) };
  }

  it("scrolls from the search field", () => {
    const { element, scroll, leave } = explanation(500);
    const press = (name: string, init?: KeyboardEventInit) => {
      const event = key(name, init);
      scroll.keydown(event);
      return event.defaultPrevented;
    };
    expect(press("PageDown")).toBe(true);
    expect(element.scrollTop).toBe(100);
    press("End");
    expect(element.scrollTop).toBe(500);
    press("PageUp");
    expect(element.scrollTop).toBe(400);
    press("Home");
    expect(element.scrollTop).toBe(0);
    for (const init of [
      { shiftKey: true },
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { isComposing: true },
    ]) {
      expect(press("End", init)).toBe(false);
    }
    expect(press("ArrowDown")).toBe(false);
    leave();
    expect(press("End")).toBe(false);
    expect(element.scrollTop).toBe(0);
  });

  it("leaves the keys to the field when everything is in view", () => {
    const { scroll } = explanation(100);
    const event = key("End");
    scroll.keydown(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
