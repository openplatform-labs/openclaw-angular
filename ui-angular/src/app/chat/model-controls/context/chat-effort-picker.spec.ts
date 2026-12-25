import { resolveChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import { describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import { ChatEffortPicker } from "./chat-effort-picker";
import type { EffortPickerOptions } from "./effort-picker";

prepareJsdomForPopovers();

const sessionKey = "effort-session";
const TRIGGER = "[data-chat-thinking-select]";
const PANEL = ".chat-controls__effort-menu";
const SLIDER = "[data-chat-thinking-slider]";

const thinking = (levels: readonly string[], session: Record<string, unknown> = {}) =>
  resolveChatThinkingSelectState({
    catalog: [],
    sessionKey,
    sessionsResult: null,
    session: {
      thinkingDefault: "high",
      thinkingLevels: levels.map((id) => ({ id, label: id })),
      ...session,
    },
  });

const speed = (patch: Partial<EffortPickerOptions["fastMode"]> = {}) => ({
  active: false,
  currentOverride: "off",
  persistedOverride: "off",
  disabled: false,
  label: "Off",
  nextValue: "on",
  supported: true,
  ...patch,
});

const pickerOptions = (patch: Record<string, unknown> = {}) =>
  ({
    disabled: false,
    thinkingDisabled: false,
    sessionKey,
    thinking: thinking(["low", "medium", "high"]),
    fastMode: speed({ supported: false }),
    onFastModeSelect: vi.fn(async () => undefined),
    onThinkingSelect: vi.fn(async () => undefined),
    ...patch,
  }) as unknown as EffortPickerOptions;

async function mountPicker(patch: Record<string, unknown> = {}) {
  let options = pickerOptions(patch);
  const view = await mountView(ChatEffortPicker, { options });
  return {
    ...view,
    options: () => options,
    async change(next: Record<string, unknown>) {
      options = { ...options, ...next } as EffortPickerOptions;
      await view.update({ options });
    },
    async open() {
      await view.click(TRIGGER);
      await view.appears(PANEL);
    },
    slider: () => view.get<HTMLInputElement>(SLIDER),
    drag(value: string, type: "input" | "change" = "input") {
      const slider = view.get<HTMLInputElement>(SLIDER);
      slider.value = value;
      slider.dispatchEvent(new Event(type, { bubbles: true }));
      return view.settle();
    },
  };
}

describe("effort picker view", () => {
  it("opens beside its button without taking the focus, and returns it on Escape", async () => {
    const view = await mountPicker();
    const trigger = view.get(TRIGGER);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.focus();
    await view.open();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(trigger);

    view.slider().focus();
    await view.press("Escape", { isComposing: true });
    expect(view.get<HTMLDetailsElement>("details").open).toBe(true);
    await view.press("Escape");
    expect(view.get<HTMLDetailsElement>("details").open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("follows a details element that a script opens and closes", async () => {
    const view = await mountPicker();
    const details = view.get<HTMLDetailsElement>("details");
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    await view.appears(PANEL);
    expect(view.get(TRIGGER).getAttribute("aria-expanded")).toBe("true");
    details.open = false;
    details.dispatchEvent(new Event("toggle"));
    await view.settle();
    expect(view.get(TRIGGER).getAttribute("aria-expanded")).toBe("false");
  });

  it("stays closed while it is disabled", async () => {
    const view = await mountPicker({ disabled: true, disabledReason: "Read only" });
    expect(view.get(TRIGGER).getAttribute("aria-description")).toBe("Read only");
    await view.click(TRIGGER);
    expect(view.get<HTMLDetailsElement>("details").open).toBe(false);
  });

  it("previews while dragging, and saves the nearest level once", async () => {
    const view = await mountPicker();
    await view.open();
    expect(view.text(".chat-controls__effort-value")).toBe("High");
    await view.drag("0.28");
    expect(view.text(".chat-controls__effort-value")).toBe("Low");
    expect(view.options().onThinkingSelect).not.toHaveBeenCalled();
    await view.drag("0.28", "change");
    expect(view.slider().value).toBe("0");
    expect(view.options().onThinkingSelect).toHaveBeenCalledExactlyOnceWith("low", sessionKey);
  });

  it.each(["pointercancel", "blur"])("forgets a preview on %s", async (type) => {
    const view = await mountPicker();
    await view.open();
    await view.drag("0.4");
    view.slider().dispatchEvent(new Event(type));
    await view.settle();
    expect(view.slider().value).toBe("2");
    expect(view.options().onThinkingSelect).not.toHaveBeenCalled();
  });

  it("starts every opening with the saved level", async () => {
    const view = await mountPicker();
    await view.open();
    await view.drag("0.4");
    const first = view.get(PANEL);
    await view.click(TRIGGER);
    expect(view.find(PANEL)).toBeNull();
    await view.open();
    expect(view.get(PANEL)).not.toBe(first);
    expect(view.slider().value).toBe("2");
    expect(view.text(".chat-controls__effort-value")).toBe("High");
  });

  it("saves a level that the model does not have by a click on it", async () => {
    const view = await mountPicker({
      thinking: thinking(["low", "medium"], { thinkingDefault: "low", thinkingLevel: "max" }),
    });
    await view.open();
    const slider = view.slider();
    expect(slider.classList).toContain("chat-controls__reasoning-range--unanchored");
    slider.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await view.click(SLIDER);
    expect(view.options().onThinkingSelect).toHaveBeenCalledOnce();

    // After a drag the browser sends a click too, which saves nothing again.
    slider.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await view.drag("1", "change");
    await view.click(SLIDER);
    expect(view.options().onThinkingSelect).toHaveBeenCalledTimes(2);
  });

  it("shows the only level as a pressed button", async () => {
    const view = await mountPicker({ thinking: thinking([], { thinkingDefault: "off" }) });
    if (!view.find(TRIGGER)) {
      expect(view.find(PANEL)).toBeNull();
      return;
    }
    await view.open();
    expect(view.get(".chat-controls__reasoning-option").getAttribute("aria-pressed")).toBe("true");
  });

  it("moves through the speeds with the arrow keys as a radio group", async () => {
    const view = await mountPicker({ fastMode: speed() });
    await view.open();
    const group = view.get('[role="radiogroup"]');
    const radios = () => [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios().length).toBeGreaterThan(1);
    expect(radios().filter((radio) => radio.tabIndex === 0)).toHaveLength(1);
    const start = radios().findIndex((radio) => radio.getAttribute("aria-checked") === "true");
    radios()[start]?.focus();
    const event = await view.press("ArrowRight");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(radios()[(start + 1) % radios().length]);
    expect(view.options().onFastModeSelect).toHaveBeenCalledOnce();
    await view.press("Home");
    expect(document.activeElement).toBe(radios()[0]);
    await view.press("End");
    expect(document.activeElement).toBe(radios().at(-1));
    expect((await view.press("a")).defaultPrevented).toBe(false);
  });
});
