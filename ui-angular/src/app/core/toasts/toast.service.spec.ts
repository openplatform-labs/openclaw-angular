import { Component, ElementRef, inject } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { showToast } from "@ui/lib/toast.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openModalLayer } from "../dialogs/modal-layer";
import { toastCopy, toastHasAction, toastLiveRegion } from "./toast-copy";
import { ToastService } from "./toast.service";

const EXIT_MS = 200;

@Component({
  selector: "openclaw-toast-host",
  template: `@for (entry of toasts.entries(); track entry.id) {
    <button>{{ entry.options.message }}</button>
  }`,
})
class ToastHost {
  readonly toasts = inject(ToastService);
  constructor() {
    this.toasts.connectHost(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}

@Component({ selector: "app-shell", imports: [ToastHost], template: "<openclaw-toast-host />" })
class Shell {}

@Component({ selector: "app-wrong-host", template: "" })
class WrongHost {
  constructor() {
    inject(ToastService).connectHost(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}

let toasts: ToastService;
let fixture: ComponentFixture<Shell>;

const messages = () => toasts.entries().map((entry) => entry.options.message);
const entry = (message: string) => {
  const found = toasts.entries().find((candidate) => candidate.options.message === message);
  if (!found) {
    throw new Error(`Missing toast: ${message}`);
  }
  return found;
};
const host = () => {
  const element = document.querySelector<HTMLElement>("openclaw-toast-host");
  if (!element) {
    throw new Error("Missing toast host");
  }
  return element;
};

function mount() {
  fixture = TestBed.createComponent(Shell);
  fixture.detectChanges();
}

let showPopover: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no popover API.
  showPopover = vi.fn();
  Object.assign(HTMLElement.prototype, { showPopover, hidePopover: vi.fn() });
  toasts = TestBed.inject(ToastService);
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
  Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
  vi.useRealTimers();
});

describe("ToastService", () => {
  it("holds toasts until a host is connected", () => {
    expect(toasts.show({ severity: undefined, message: "Early" })).toBe(false);
    expect(toasts.entries()).toEqual([]);
    mount();
    expect(messages()).toEqual(["Early"]);
  });

  it("rejects a host component with another selector", () => {
    expect(() => TestBed.createComponent(WrongHost)).toThrow("openclaw-toast-host");
  });

  it("renders toasts from ui/src newest first and restarts a repeated one", async () => {
    mount();
    const onDismiss = vi.fn();
    expect(showToast({ severity: undefined, message: "First", onDismiss })).toBe(true);
    showToast({ severity: undefined, message: "Second", placement: "top-right" });
    showToast({ severity: undefined, message: "First" });
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("replaced");
    expect(messages()).toEqual(["First", "Second"]);
    expect(toasts.lanes()["top-right"].map(({ options }) => options.message)).toEqual(["Second"]);
    fixture.detectChanges();
    expect(host().textContent).toContain("First");
  });

  it("shows the popover after rendering", async () => {
    mount();
    toasts.show({ severity: "info", message: "Saved" });
    expect(showPopover).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(50);
    expect(showPopover).toHaveBeenCalled();
    expect(host().textContent).toContain("Saved");
  });

  it("keeps the fourth toast paused until a slot frees", async () => {
    mount();
    const dismissed: string[] = [];
    for (const message of ["One", "Two", "Three", "Four"]) {
      toasts.show({
        severity: undefined,
        message,
        durationMs: 100,
        onDismiss: () => dismissed.push(message),
      });
    }
    expect(entry("One").depth).toBe(toasts.visibleLimit);
    await vi.advanceTimersByTimeAsync(100);
    expect(entry("Two").active).toBe(false);
    expect(entry("One").depth).toBe(0);
    await vi.advanceTimersByTimeAsync(100 + EXIT_MS);
    expect(dismissed.at(-1)).toBe("One");
    expect(toasts.entries()).toEqual([]);
  });

  it("pauses an open lane and resumes the remaining time", async () => {
    mount();
    const onDismiss = vi.fn();
    toasts.show({ severity: undefined, message: "Archived", durationMs: 100, onDismiss });
    await vi.advanceTimersByTimeAsync(40);
    toasts.setHovered("top-center", true);
    expect(toasts.openLanes()).toEqual(["top-center"]);
    await vi.advanceTimersByTimeAsync(500);
    toasts.setHovered("top-center", false);
    await vi.advanceTimersByTimeAsync(59 + EXIT_MS);
    expect(onDismiss).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("timeout");
  });

  it("resumes when the focused control was removed with its toast", async () => {
    mount();
    const onDismiss = vi.fn();
    toasts.setLaneElement("top-center", host());
    toasts.show({ severity: undefined, message: "Later", durationMs: 100, onDismiss });
    toasts.show({
      severity: undefined,
      message: "Undo me",
      actionLabel: "Undo",
      onAction: vi.fn(),
    });
    await vi.advanceTimersByTimeAsync(20);
    host().querySelector("button")?.focus();
    toasts.setFocused("top-center", true);
    await vi.advanceTimersByTimeAsync(500);
    expect(onDismiss).not.toHaveBeenCalled();
    toasts.runAction(entry("Undo me"));
    await vi.advanceTimersByTimeAsync(500 + EXIT_MS);
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("timeout");
  });

  it("dismisses with an exit phase, on request or by signal", async () => {
    mount();
    const controller = new AbortController();
    const onDismiss = vi.fn();
    toasts.show({ severity: undefined, message: "A", onDismiss, signal: controller.signal });
    toasts.show({ severity: undefined, message: "B", onDismiss });
    toasts.show({ severity: undefined, message: "Sticky", dismissible: false, durationMs: null });
    controller.abort();
    toasts.dismiss(entry("B"));
    toasts.dismiss(entry("Sticky"));
    expect(toasts.entries().map(({ active }) => active)).toEqual([true, false, false]);
    expect(onDismiss).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(EXIT_MS);
    expect(onDismiss.mock.calls).toEqual([["dismiss"], ["dismiss"]]);
    expect(messages()).toEqual(["Sticky"]);
    toasts.dismissAll();
    expect(toasts.entries()).toEqual([]);
  });

  it("closes on an action, but not when the browser opens the link", () => {
    mount();
    const order: string[] = [];
    toasts.show({
      severity: "success",
      message: "Created",
      actionLabel: "Open",
      actionHref: "/chat",
      onAction: (event) => order.push(event ? "link" : "button"),
      onDismiss: (reason) => order.push(reason),
    });
    toasts.runAction(entry("Created"), new MouseEvent("click", { metaKey: true }));
    expect(messages()).toEqual(["Created"]);
    toasts.runAction(entry("Created"), new MouseEvent("click"));
    expect(order).toEqual(["link", "action", "link"]);
    expect(toasts.entries()).toEqual([]);
  });

  it("survives a move in the document and ends with its host", async () => {
    mount();
    const drawer = document.body.appendChild(document.createElement("nav"));
    const onDismiss = vi.fn();
    toasts.show({ severity: undefined, message: "Kept", onDismiss });
    drawer.append(host());
    expect(messages()).toEqual(["Kept"]);
    fixture.destroy();
    drawer.remove();
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith("disconnected");
    expect(toasts.entries()).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("moves into a modal that opens later and back out when it closes", async () => {
    mount();
    const modal = document.createElement("openclaw-modal-dialog");
    const container = modal.appendChild(document.createElement("div"));
    Object.assign(modal, { getOverlayContainer: () => container });
    document.body.append(modal);
    const home = host().parentElement;
    toasts.show({ severity: "error", message: "Failed" });
    const close = openModalLayer(modal);
    modal.dispatchEvent(new CustomEvent("overlay-after-show", { bubbles: true, composed: true }));
    expect(host().parentElement).toBe(container);
    expect(messages()).toEqual(["Failed"]);
    close();
    modal.dispatchEvent(new CustomEvent("overlay-after-hide", { bubbles: true, composed: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(host().parentElement).toBe(home);
    expect(messages()).toEqual(["Failed"]);
  });
});

describe("toast copy", () => {
  it("splits the first sentence off as the title", () => {
    expect(toastCopy({ severity: undefined, message: "Saved. Reload to see it." })).toEqual({
      title: "Saved.",
      description: "Reload to see it.",
    });
    expect(
      toastCopy({ severity: undefined, message: "Saved. Reload.", description: "Later" }),
    ).toEqual({ title: "Saved. Reload.", description: "Later" });
    expect(toastCopy({ severity: undefined, message: "Copied" }).description).toBeUndefined();
  });

  it("interrupts only for errors and needs a handler for an action", () => {
    expect(toastLiveRegion({ severity: "error", message: "" }).role).toBe("alert");
    expect(toastLiveRegion({ severity: "warning", message: "" }).live).toBe("polite");
    expect(toastHasAction({ severity: undefined, message: "", actionLabel: "Undo" })).toBe(false);
  });
});
