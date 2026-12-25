import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { mountThreadMenu, type ThreadMenuAction } from "../../transcript/view/thread-menu";
import { provideChatThreadMenu } from "./chat-thread-menu";

function open(actions: readonly ThreadMenuAction[]) {
  TestBed.configureTestingModule({ providers: [provideChatThreadMenu()] });
  // Runs the initializers of the environment.
  TestBed.inject(ApplicationRef);
  const parent = document.body.appendChild(document.createElement("div"));
  const menu = mountThreadMenu(actions, parent, 40, 60);
  onTestFinished(() => {
    menu.dispose();
    parent.remove();
  });
  return { menu, parent };
}

it("is in the page at once, at the given point, with the focus on what can be used", () => {
  const onClick = vi.fn();
  const { menu, parent } = open([
    { label: "Reply", disabled: true, onClick: vi.fn() },
    { label: "Copy", onClick },
  ]);
  expect(menu.element.parentElement).toBe(parent);
  expect(menu.element.matches('.chat-reply-context-menu[role="menu"]')).toBe(true);
  expect(menu.element.getAttribute("aria-label")).toBeTruthy();
  expect([menu.element.style.left, menu.element.style.top]).toEqual(["40px", "60px"]);
  expect(menu.firstButton?.textContent?.trim()).toBe("Copy");
  menu.firstButton?.click();
  expect(onClick).toHaveBeenCalledOnce();
  menu.dispose();
  expect(parent.childElementCount).toBe(0);
});

it("gives an action its label, to show there what happened", () => {
  const onClick = vi.fn((_event: Event, label?: HTMLSpanElement) => {
    if (label) {
      label.textContent = "Copied";
    }
  });
  const { menu } = open([
    { label: "Fork", tooltip: "Starts a copy", className: "chat-fork", ariaLabel: "Fork", onClick },
  ]);
  const row = menu.element.querySelector(".chat-reply-context-menu__item.chat-fork");
  const button = row?.querySelector("button");
  expect(button?.getAttribute("aria-label")).toBe("Fork");
  button?.click();
  expect(button?.textContent?.trim()).toBe("Copied");
  expect(onClick.mock.calls[0]?.[0].currentTarget ?? button).toBe(button);
});

it("is there only as long as the chat routes", () => {
  const { menu, parent } = open([{ label: "Copy", onClick: vi.fn() }]);
  menu.dispose();
  TestBed.resetTestingModule();
  expect(() => mountThreadMenu([], parent, 0, 0)).toThrow("not registered");
});
