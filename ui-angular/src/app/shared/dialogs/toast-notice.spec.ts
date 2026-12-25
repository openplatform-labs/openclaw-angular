import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ToastOptions } from "@ui/lib/toast.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom, press } from "./testing/dialog-dom";
import { ToastNotice } from "./toast-notice";

@Component({
  imports: [ToastNotice],
  template: `
    <openclaw-toast-notice
      [options]="options()"
      [active]="active()"
      [depth]="depth()"
      [open]="false"
      [dismissible]="dismissible()"
      [dismissLabel]="dismissLabel()"
      (dismiss)="dismissed()"
      (run)="run($event)"
    />
  `,
})
class Page {
  readonly options = signal<ToastOptions>({ severity: "success", message: "Saved" });
  readonly active = signal(true);
  readonly depth = signal(0);
  readonly dismissible = signal(true);
  readonly dismissLabel = signal<string | undefined>(undefined);
  readonly dismissed = vi.fn();
  readonly run = vi.fn((event: Event) => event.preventDefault());
}

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => dom.restore());

function render(options?: ToastOptions) {
  const fixture = TestBed.createComponent(Page);
  const page = fixture.componentInstance;
  if (options) {
    page.options.set(options);
  }
  document.body.append(fixture.nativeElement);
  const update = () => TestBed.tick();
  update();
  const card = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(".app-toast")!;
  return { page, card, update };
}

function swipe(card: Element, target: Element, up: number, sideways = 0) {
  const touch = (x: number, y: number) => ({ identifier: 1, target, clientX: x, clientY: y });
  const send = (type: string, x: number, y: number, touches: boolean) => {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
      touches: touches ? [touch(x, y)] : [],
      changedTouches: [touch(x, y)],
    });
    target.dispatchEvent(event);
    return event;
  };
  send("touchstart", 100, 100, true);
  const move = send("touchmove", 100 + sideways, 100 - up, true);
  send("touchend", 100 + sideways, 100 - up, false);
  return move.defaultPrevented;
}

describe("ToastNotice", () => {
  it.each([
    ["success", "status", "polite"],
    ["progress", "status", "polite"],
    ["error", "alert", "assertive"],
  ] as const)("announces %s as a %s", (severity, role, live) => {
    const { card } = render({ severity, message: "First line" });
    expect(card.classList.contains(`app-toast--${severity}`)).toBe(true);
    expect(card.getAttribute("role")).toBe(role);
    expect(card.getAttribute("aria-live")).toBe(live);
    expect(card.querySelector(".app-toast__icon svg path")).not.toBeNull();
  });

  it("shows message, description and a node that the caller built", () => {
    const { page, card, update } = render({
      severity: "error",
      message: "Not saved",
      description: "The disk is full.",
    });
    expect(card.querySelector(".app-toast__message")?.textContent).toBe("Not saved");
    expect(card.querySelector(".app-toast__description")?.textContent).toBe("The disk is full.");
    const link = document.createElement("a");
    link.textContent = "Open";
    page.options.set({ severity: undefined, message: link });
    update();
    expect(card.querySelector(".app-toast__message")?.firstElementChild).toBe(link);
    expect(card.querySelector(".app-toast__icon")).toBeNull();
  });

  it("shows whose notice it is", () => {
    const avatar = { id: "gardener", name: "gardener" };
    const { card } = render({ severity: undefined, message: "Replied", avatar });
    expect(card.querySelector(".app-toast__avatar")?.textContent).toBe("G");
  });

  it("reports its action, as a button or as a link", () => {
    const { page, card, update } = render({
      severity: "success",
      message: "Archived",
      actionLabel: "Undo",
      onAction: () => undefined,
    });
    card.querySelector<HTMLButtonElement>("button.app-toast__action")!.click();
    expect(page.run).toHaveBeenCalledTimes(1);
    page.options.update((options) => ({ ...options, actionHref: "/archive" }));
    update();
    const link = card.querySelector<HTMLAnchorElement>("a.app-toast__action")!;
    expect(link.getAttribute("href")).toBe("/archive");
    link.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(page.run).toHaveBeenCalledTimes(2);
  });

  it("dismisses with its named button and with Escape, which goes no further", () => {
    const { page, card, update } = render();
    const outside = vi.fn();
    document.body.addEventListener("keydown", outside, { once: true });
    const close = card.querySelector<HTMLButtonElement>(".app-toast__dismiss")!;
    expect(close.getAttribute("aria-label")).toBe("Dismiss");
    close.click();
    expect(press("Escape", close).defaultPrevented).toBe(true);
    expect(page.dismissed).toHaveBeenCalledTimes(2);
    expect(outside).not.toHaveBeenCalled();
    page.dismissLabel.set("Hide the error");
    update();
    expect(close.getAttribute("aria-label")).toBe("Hide the error");
    page.dismissible.set(false);
    update();
    expect(card.querySelector(".app-toast__dismiss")).toBeNull();
    press("Escape", card);
    expect(page.dismissed).toHaveBeenCalledTimes(2);
    expect(outside).toHaveBeenCalledTimes(1);
  });

  it("dismisses with a deliberate swipe up only", () => {
    const { page, card, update } = render();
    const message = card.querySelector(".app-toast__message")!;
    expect(swipe(card, message, 5)).toBe(false);
    expect(swipe(card, message, 30)).toBe(true);
    expect(swipe(card, message, 60, 80)).toBe(false);
    expect(swipe(card, message, -60)).toBe(false);
    expect(swipe(card, card.querySelector(".app-toast__dismiss")!, 60)).toBe(false);
    expect(page.dismissed).not.toHaveBeenCalled();
    expect(swipe(card, message, 60)).toBe(true);
    expect(page.dismissed).toHaveBeenCalledTimes(1);
    page.active.set(false);
    update();
    swipe(card, message, 60);
    expect(page.dismissed).toHaveBeenCalledTimes(1);
  });

  it("is inert behind the visible part of a closed stack", () => {
    const { page, card, update } = render();
    expect(card.hasAttribute("inert")).toBe(false);
    page.depth.set(3);
    update();
    expect(card.hasAttribute("inert")).toBe(true);
    expect(card.dataset["depth"]).toBe("3");
  });
});
