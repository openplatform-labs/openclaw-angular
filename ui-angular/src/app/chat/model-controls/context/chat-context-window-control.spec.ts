import { expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import { ChatContextWindowControl } from "./chat-context-window-control";

prepareJsdomForPopovers();

it("selects context sizes in numeric order and follows updated selection", async () => {
  const onSelect = vi.fn(async () => {});
  const contextWindow = {
    options: [
      { id: "1m", label: "1M", contextWindow: 1_000_000 },
      { id: "272k", label: "272K", contextWindow: 272_000 },
    ],
    selected: "272k",
    disabled: false,
    onSelect,
  };
  const view = await mountView(ChatContextWindowControl, {
    contextWindow,
    sessionKey: "agent:main:synthetic",
  });
  const trigger = ".chat-controls__context-trigger";
  const choices = () => view.all('[role="menuitemradio"]');
  expect(view.text(trigger)).toBe("272K");
  expect(view.get(trigger).getAttribute("aria-label")).toMatch(/^Context window:/u);
  await view.click(trigger);
  expect(choices().map((choice) => choice.textContent.trim())).toEqual(["272K", "1M"]);
  choices()[0]?.click();
  await view.settle();
  expect(onSelect).not.toHaveBeenCalled();
  await view.click(trigger);
  choices()[1]?.click();
  await view.settle();
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("1m", "agent:main:synthetic");
  await view.update({ contextWindow: { ...contextWindow, selected: "1m", disabled: true } });
  expect(view.text(trigger)).toBe("1M");
  expect(view.get(trigger).hasAttribute("disabled")).toBe(true);
  await view.update({ contextWindow: { ...contextWindow, selected: "unavailable" } });
  expect(view.find(trigger)).toBeNull();
});
